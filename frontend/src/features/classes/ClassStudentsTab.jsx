import { useOutletContext } from "react-router-dom";
import { useSession } from "../../lib/session.js";
import ClassDetailsPanel from "../resources/ClassDetailsPanel.jsx";

export default function ClassStudentsTab() {
  const { classRow } = useOutletContext();
  const { user, notify } = useSession();
  return <ClassDetailsPanel key={classRow.id} target={classRow} notify={notify} readOnly={user.role !== "ADMIN"} />;
}
