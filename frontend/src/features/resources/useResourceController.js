import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createResource,
  deleteResource,
  listResource,
  listStudents,
  setTeacherActive,
  updateResource,
} from "../../api.js";
import {
  keys,
  OPTION_STALE_MS,
  invalidateRelated,
  optimisticToggle,
  restoreSnapshots,
  toggledRow,
} from "../../lib/queries.js";
import { relation, schemas } from "../../lib/schema.js";
import { createFormValues, toResourcePayload } from "./formValues.js";

// loadRows = false: chỉ dùng biểu mẫu và các thao tác, không tải danh sách (trang của một lớp).
export default function useResourceController(resource, user, notify, { loadRows = true } = {}) {
  const schema = schemas[resource];
  const teacher = user.role === "TEACHER";
  const client = useQueryClient();
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(null);

  const rowsQuery = useQuery({
    queryKey: resource === "students" ? keys.students(query) : keys.resource(resource),
    queryFn: () => (resource === "students" ? listStudents(query) : listResource(resource)),
    enabled: loadRows,
  });
  const optionNames = useMemo(
    () => [
      ...new Set([
        ...schema.fields.map((field) => relation[field[2]]).filter(Boolean),
        ...(["attendance", "grades", "payments"].includes(resource) ? ["enrollments"] : []),
      ]),
    ],
    [resource, schema.fields],
  );
  const optionQueries = useQueries({
    queries: optionNames.map((name) => ({
      queryKey: keys.option(name),
      queryFn: () => (name === "classes" && teacher ? Promise.resolve(user.classes || []) : listResource(name)),
      staleTime: OPTION_STALE_MS,
    })),
  });
  const options = Object.fromEntries(optionNames.map((name, index) => [name, optionQueries[index].data || []]));
  const loadError = (loadRows && rowsQuery.error) || optionQueries.find((item) => item.error)?.error;
  useEffect(() => {
    if (loadError) notify(loadError.message, "error");
  }, [loadError, notify]);

  const saveMutation = useMutation({
    mutationFn: (values) => {
      const body = toResourcePayload(resource, values, teacher);
      return values.id ? updateResource(resource, values.id, body) : createResource(resource, body);
    },
    onSuccess: () => {
      setForm(null);
      notify("Đã lưu thay đổi.");
    },
    onError: (error) => notify(error.message, "error"),
    onSettled: () => invalidateRelated(client, resource),
  });
  const deleteMutation = useMutation({
    mutationFn: (row) => deleteResource(resource, row.id),
    onSuccess: () => notify("Đã xóa bản ghi."),
    onError: (error) => notify(error.message, "error"),
    onSettled: () => invalidateRelated(client, resource),
  });
  const toggleMutation = useMutation({
    mutationFn: (row) => {
      const next = toggledRow(resource, row);
      if (resource === "users") return setTeacherActive(row.id, Boolean(next.is_active));
      // Máy chủ chỉ nhận true/false cho tình trạng lớp, không nhận 0/1.
      return updateResource(resource, row.id, resource === "classes" ? { ...next, is_active: Boolean(next.is_active) } : next);
    },
    onMutate: (row) => optimisticToggle(client, resource, row),
    onSuccess: () => notify("Đã cập nhật tình trạng."),
    onError: (error, _row, snapshots) => {
      restoreSnapshots(client, snapshots);
      notify(error.message, "error");
    },
    onSettled: () => invalidateRelated(client, resource),
  });

  async function deleteRow(row) {
    if (deleteMutation.isPending) return false;
    try {
      await deleteMutation.mutateAsync(row);
      return true;
    } catch {
      return false;
    }
  }
  return {
    busy: saveMutation.isPending || deleteMutation.isPending || toggleMutation.isPending,
    form,
    options,
    query,
    rows: rowsQuery.data || [],
    schema,
    teacher,
    loading: rowsQuery.isPending || optionQueries.some((item) => item.isPending),
    error: loadError,
    refresh: () => Promise.all([rowsQuery.refetch(), ...optionQueries.map((item) => item.refetch())]),
    deleteRow,
    openForm: (row) => setForm(createFormValues(resource, row)),
    saveForm: (event) => {
      event.preventDefault();
      if (!saveMutation.isPending) saveMutation.mutate(form);
    },
    setForm,
    setQuery,
    toggleRow: (row) => {
      if (!toggleMutation.isPending) toggleMutation.mutate(row);
    },
  };
}
