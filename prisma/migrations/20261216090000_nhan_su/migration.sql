-- Mã số nhân viên và chức danh (nhập từ danh sách nhân sự của xưởng)
ALTER TABLE "users" ADD COLUMN "employee_code" VARCHAR(30);
ALTER TABLE "users" ADD COLUMN "job_title" VARCHAR(150);
CREATE UNIQUE INDEX "users_employee_code_key" ON "users"("employee_code");
