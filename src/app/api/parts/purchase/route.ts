import { api } from "@/lib/api";
import { purchaseList } from "@/lib/purchase";

// Danh sách vật tư đề xuất mua
export const GET = api(["part.view"], async () => purchaseList());
