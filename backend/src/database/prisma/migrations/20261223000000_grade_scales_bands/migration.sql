-- Configurable grading: one active scale per school, bands mapping a
-- percentage to a letter grade. Without any row the built-in default applies.

CREATE TABLE "erp"."GradeScale" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GradeScale_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "erp"."GradeBand" (
    "id" TEXT NOT NULL,
    "scaleId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "minPercent" DOUBLE PRECISION NOT NULL,
    "gpa" DOUBLE PRECISION,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "GradeBand_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GradeScale_schoolId_name_key" ON "erp"."GradeScale"("schoolId", "name");
CREATE INDEX "GradeScale_schoolId_isActive_idx" ON "erp"."GradeScale"("schoolId", "isActive");
CREATE UNIQUE INDEX "GradeBand_scaleId_label_key" ON "erp"."GradeBand"("scaleId", "label");
CREATE INDEX "GradeBand_scaleId_sortOrder_idx" ON "erp"."GradeBand"("scaleId", "sortOrder");

ALTER TABLE "erp"."GradeScale" ADD CONSTRAINT "GradeScale_schoolId_fkey"
  FOREIGN KEY ("schoolId") REFERENCES "erp"."School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "erp"."GradeBand" ADD CONSTRAINT "GradeBand_scaleId_fkey"
  FOREIGN KEY ("scaleId") REFERENCES "erp"."GradeScale"("id") ON DELETE CASCADE ON UPDATE CASCADE;
