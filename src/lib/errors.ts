export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Dữ liệu") => new AppError(404, `${what} không tồn tại hoặc đã bị xóa`);
export const forbidden = () => new AppError(403, "Bạn không có quyền thực hiện thao tác này");
export const badRequest = (msg: string, details?: unknown) => new AppError(400, msg, details);
export const conflict = (msg: string) => new AppError(409, msg);
