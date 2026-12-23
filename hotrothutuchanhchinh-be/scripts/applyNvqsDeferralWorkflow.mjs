/**
 * Gắn quy trình tạm hoãn NVQS:
 * trợ lý phòng CTCT → trưởng phòng → phó hiệu trưởng (chỉ bước này ký).
 *   node scripts/applyNvqsDeferralWorkflow.mjs
 *   node scripts/applyNvqsDeferralWorkflow.mjs --confirm
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const confirm = process.argv.includes('--confirm');

await mongoose.connect(process.env.MONGO_URI);
const users = mongoose.connection.db.collection('users');
const loaiDons = mongoose.connection.db.collection('loaidons');
const workflows = mongoose.connection.db.collection('workflows');

const staff = await users
  .find(
    { role: { $in: ['phong_assistant', 'department_head', 'vice_principal'] }, isActive: { $ne: false } },
    { projection: { fullName: 1, role: 1, department: 1, email: 1 } },
  )
  .toArray();

const departments = [...new Set(staff.map((u) => String(u.department || '').trim()).filter(Boolean))];
console.log('DEPARTMENTS');
for (const dept of departments) {
  const roles = staff.filter((u) => String(u.department || '').trim() === dept).map((u) => u.role);
  console.log(`- ${dept} :: ${roles.join(', ')}`);
}

const forms = await loaiDons
  .find(
    { eligibility: { $in: ['nvqs_before_grad', 'nvqs_after_grad'] } },
    { projection: { tenDon: 1, eligibility: 1, workflowId: 1, isActive: 1 } },
  )
  .toArray();

console.log('FORMS');
for (const form of forms) {
  console.log(`- ${form.eligibility} | ${form.tenDon} | active=${form.isActive !== false} | workflow=${form.workflowId || 'none'}`);
}

const ctctHeads = staff.filter(
  (u) =>
    u.role === 'department_head' &&
    /công tác chính trị|ctct|chính trị và sinh viên/i.test(String(u.department || '')),
);
const ctctAssistants = staff.filter(
  (u) =>
    u.role === 'phong_assistant' &&
    /công tác chính trị|ctct|chính trị và sinh viên/i.test(String(u.department || '')),
);

const department =
  ctctHeads[0]?.department?.trim() ||
  ctctAssistants[0]?.department?.trim() ||
  '';

console.log(`MATCHED_DEPARTMENT=${department || '(none)'}`);
console.log(`HEADS=${ctctHeads.length} ASSISTANTS=${ctctAssistants.length} VICE=${staff.filter((u) => u.role === 'vice_principal').length}`);

if (!confirm) {
  await mongoose.disconnect();
  process.exit(0);
}

if (!department) {
  console.error('Không tìm thấy phòng Công tác chính trị và sinh viên.');
  await mongoose.disconnect();
  process.exit(1);
}
if (!ctctAssistants.length || !ctctHeads.length) {
  console.error('Thiếu trợ lý phòng hoặc trưởng phòng của đơn vị này.');
  await mongoose.disconnect();
  process.exit(1);
}
if (!forms.length) {
  console.error('Không tìm thấy mẫu đơn tạm hoãn NVQS.');
  await mongoose.disconnect();
  process.exit(1);
}

const buildSteps = () => [
  {
    stepOrder: 1,
    stepName: `Trợ lý phòng — ${department}`,
    role: 'phong_assistant',
    fromRole: 'student',
    assigneeDepartment: department,
    action: 'review',
    isRequired: true,
    allowReject: false,
    allowReturn: true,
    allowSign: false,
    requiresSignature: false,
    returnTo: 'student',
  },
  {
    stepOrder: 2,
    stepName: `Trưởng phòng — ${department}`,
    role: 'department_head',
    fromRole: 'phong_assistant',
    assigneeDepartment: department,
    action: 'approve',
    isRequired: true,
    allowReject: false,
    allowReturn: true,
    allowSign: false,
    requiresSignature: false,
    returnTo: 'previous',
  },
  {
    stepOrder: 3,
    stepName: 'Phó Hiệu trưởng',
    role: 'vice_principal',
    fromRole: 'department_head',
    assigneeDepartment: null,
    action: 'sign',
    isRequired: true,
    allowReject: false,
    allowReturn: true,
    allowSign: true,
    requiresSignature: true,
    returnTo: 'previous',
  },
];

for (const form of forms) {
  const steps = buildSteps();
  const name = `Quy trình — ${form.tenDon}`;
  let workflowId = form.workflowId;
  if (workflowId) {
    await workflows.updateOne(
      { _id: workflowId },
      { $set: { name, steps, loaiDonId: form._id, isDefault: false, isActive: true, updatedAt: new Date() } },
    );
  } else {
    const owned = await workflows.findOne({ loaiDonId: form._id });
    if (owned) {
      workflowId = owned._id;
      await workflows.updateOne(
        { _id: owned._id },
        { $set: { name, steps, isDefault: false, isActive: true, updatedAt: new Date() } },
      );
    } else {
      const inserted = await workflows.insertOne({
        name,
        loaiDonId: form._id,
        isDefault: false,
        isActive: true,
        steps,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      workflowId = inserted.insertedId;
    }
    await loaiDons.updateOne({ _id: form._id }, { $set: { workflowId } });
  }
  console.log(`UPDATED ${form.eligibility} workflow=${workflowId}`);
}

await mongoose.disconnect();
