const { PrismaClient } = require('@prisma/client');
const { hash } = require('bcrypt');

async function main() {
  const phone = process.env.ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || 'Administradora';
  if (!phone || !/^\d{8,15}$/.test(phone) || !password || password.length < 8) {
    throw new Error('Configure ADMIN_PHONE y ADMIN_PASSWORD (mínimo 8 caracteres) para la semilla');
  }
  const prisma = new PrismaClient();
  try {
    await prisma.user.upsert({ where: { phone }, create: { phone, name, passwordHash: await hash(password, 12), role: 'ADMIN' }, update: {} });
  } finally { await prisma.$disconnect(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
