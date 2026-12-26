import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { generateInvoices, updatePayment } from "../../api.js";
import { formatMoney } from "../../lib/clock.js";
import { invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { paymentPayload } from "./paymentState.js";

// Tạo hoá đơn và thu tiền, dùng chung cho trang Học phí và thẻ Học phí của lớp.
// Không optimistic với tiền: chỉ báo đã thu sau khi server xác nhận;
// không tự thử lại mutation để tránh gửi lặp khi mất kết nối.
export default function usePaymentActions({ onGenerated }) {
  const { notify } = useSession();
  const queryClient = useQueryClient();
  const [collectTarget, setCollectTarget] = useState(null);

  const generateMutation = useMutation({
    mutationFn: ({ classId, month }) => generateInvoices(Number(classId), month),
    onSuccess: async (result, values) => {
      notify(
        result.created
          ? `Đã tạo ${result.created} hoá đơn, bỏ qua ${result.skipped} hoá đơn đã có.`
          : `Không tạo mới: ${result.skipped} hoá đơn của tháng này đã tồn tại.`,
      );
      const refreshed = invalidateRelated(queryClient, "payments");
      // Đóng hộp thoại ngay; nút vẫn khóa cho tới khi dữ liệu mới về.
      onGenerated?.(values);
      await refreshed;
    },
    onError: (error) => notify(error.message, "error"),
  });
  const collectMutation = useMutation({
    mutationFn: ({ target, values }) => updatePayment(target.id, paymentPayload(target, values)),
    onSuccess: async (_result, { target, values }) => {
      notify(`Đã thu ${formatMoney(values.amount)} của ${target.full_name}.`);
      setCollectTarget(null);
      await invalidateRelated(queryClient, "payments");
    },
    onError: async (error) => {
      notify(error.message, "error");
      if (error.status !== 409) return;
      // Hộp thoại đang giữ số cũ: đóng lại và tải số mới, nút vẫn khóa tới khi tải xong.
      setCollectTarget(null);
      await invalidateRelated(queryClient, "payments");
    },
  });
  const busy = generateMutation.isPending || collectMutation.isPending;

  return {
    busy,
    generate(values) {
      if (!busy) generateMutation.mutate(values);
    },
    collectTarget,
    setCollectTarget,
    collect(values) {
      if (collectTarget && !busy) collectMutation.mutate({ target: collectTarget, values });
    },
  };
}
