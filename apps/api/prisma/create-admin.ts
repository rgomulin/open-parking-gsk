import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const email = process.env.ADMIN_EMAIL;
  if (!email) {
    throw new Error('ADMIN_EMAIL не задан');
  }
  // Пароль приходит только через stdin, в arguments/log не попадает.
  const password = (await new Promise<string>((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data.trim()));
  })).trim();
  if (password.length < 10) {
    throw new Error('Пароль слишком короткий');
  }

  const existing = await prisma.user.findFirst({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    console.log(`ADMIN уже существует: ${email} (пароль не изменён)`);
    return;
  }

  const passwordHash = await hash(password, 10);
  const user = await prisma.user.create({
    data: {
      fullName: 'Администратор ГСК',
      email,
      passwordHash,
      role: 'ADMIN',
      isMember: true,
      isOwnerNonMember: false,
      isStaff: false,
    },
    select: { id: true, email: true, role: true },
  });
  await prisma.notificationPreference.create({ data: { userId: user.id } });
  console.log(`Создан ADMIN: ${user.email} (${user.role})`);
}

main()
  .catch((error: unknown) => {
    console.error('Не удалось создать ADMIN:', String(error));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
