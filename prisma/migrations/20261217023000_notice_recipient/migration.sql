-- An approval covers the whole dispatch: who it goes to, where, what it says, and which
-- document it carries. A changed recipient sends the notice back to unapproved.
ALTER TABLE "LabNotice" ADD COLUMN "recipientKind" TEXT NOT NULL DEFAULT 'PATIENT';
ALTER TABLE "LabNotice" ADD COLUMN "recipientName" TEXT;
ALTER TABLE "LabNotice" ADD COLUMN "recipientAddress" TEXT;
ALTER TABLE "LabNotice" ADD COLUMN "approvedRecipient" TEXT;
ALTER TABLE "LabNotice" ADD COLUMN "approvedChannel" TEXT;

-- Off by default: whether a lab sends reports over WhatsApp is the lab's decision.
ALTER TABLE "Clinic" ADD COLUMN "noticeChannel" TEXT NOT NULL DEFAULT 'OFF';
