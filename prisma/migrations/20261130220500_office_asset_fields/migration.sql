-- AlterTable: tambahkan atribut inventaris perkantoran (kode aset, pemegang, ruangan/lantai)
ALTER TABLE "Asset" ADD COLUMN "assetCode" TEXT;
ALTER TABLE "Asset" ADD COLUMN "assignedTo" TEXT;
ALTER TABLE "Asset" ADD COLUMN "roomLocation" TEXT;

-- CreateIndex: kode aset unik per organisasi (NULL boleh berulang di PostgreSQL)
CREATE UNIQUE INDEX "Asset_organizationId_assetCode_key" ON "Asset"("organizationId", "assetCode");
