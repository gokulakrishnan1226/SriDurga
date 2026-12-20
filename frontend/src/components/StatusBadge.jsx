import { Badge } from "@/components/ui/badge";

const STATUS_VARIANTS = {
  Placed: "secondary",
  Pending: "warning",
  Approved: "default",
  Rejected: "destructive",
  Billed: "success",
};

const StatusBadge = ({ status }) => (
  <Badge variant={STATUS_VARIANTS[status] || "outline"}>{status}</Badge>
);

export default StatusBadge;
