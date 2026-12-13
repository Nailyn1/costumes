// Только искусственные данные отдельного локального стенда, без production/dev-БД.
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import { PrismaClient } from '../../src/prisma/generated/client';

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.port !== '55432' ||
    url.pathname !== '/costumes_broadcast_demo'
  )
    throw new Error(
      'Демо-данные разрешены только в локальной costumes_broadcast_demo:55432',
    );
  const prisma = new PrismaClient({ adapter: new PrismaPg(url.toString()) });
  try {
    await prisma.user.upsert({
      where: { login: 'broadcast-demo' },
      update: {},
      create: {
        login: 'broadcast-demo',
        name: 'Демо-сотрудник',
        password: await argon2.hash('broadcast-demo-2026'),
      },
    });
    const today = new Date().toISOString().slice(0, 10);
    const date = new Date(`${today}T00:00:00Z`);
    for (let index = 0; index < 7; index++) {
      const phone = `+7707000990${index}`;
      const client =
        (await prisma.client.findFirst({
          where: { phone, deletedAt: null },
        })) ??
        (await prisma.client.create({
          data: {
            name: [
              'Алия Демо',
              'Мария Демо',
              'Сауле Демо',
              'Дана Без WhatsApp',
              'Аружан Демо',
              'Нурлан Держатель',
              'Ирина Демо',
            ][index],
            phone,
          },
        }));
      const code = String(9400 + index);
      if (await prisma.visit.findUnique({ where: { visitCode: code } }))
        continue;
      const child = await prisma.child.create({
        data: {
          clientId: client.id,
          name: ['Маша', 'Аня', 'Аслан', 'Марат', 'Амина', 'Ерлан', 'Даша'][
            index
          ],
        },
      });
      const costume =
        index === 5
          ? await prisma.order
              .findFirstOrThrow({ where: { visit: { visitCode: '9404' } } })
              .then((order) =>
                prisma.costume.findUniqueOrThrow({
                  where: { id: order.costumeId },
                }),
              )
          : await prisma.costume.create({
              data: {
                name: [
                  'Эльза',
                  'Снегурочка',
                  'Снеговик',
                  'Пират',
                  'Принцесса',
                  'Принцесса',
                  'Белочка',
                ][index],
                parts: [{ name: 'Шапочка', qty: 1 }],
              },
            });
      const visit = await prisma.visit.create({
        data: {
          clientId: client.id,
          visitCode: code,
          startDateTime:
            index === 5 ? new Date(date.getTime() - 86400000) : date,
          endDateTime: new Date(date.getTime() + 86400000),
          issueTimeFrom: '12:00',
          issueTimeTo: '19:00',
          returnTimeUntil: '20:00',
          status: index === 5 ? 'issued' : 'reserved',
          notes: 'Искусственные данные стенда Т-124',
        },
      });
      await prisma.order.create({
        data: {
          visitId: visit.id,
          clientId: client.id,
          childId: child.id,
          costumeId: costume.id,
          startDateTime: visit.startDateTime,
          endDateTime: visit.endDateTime,
          rentPrice: 5000,
          prepaymentAmount: 1000,
          status: index === 5 ? 'issued' : 'reserved',
        },
      });
      if (index !== 2 && index !== 5)
        await prisma.notification.create({
          data: {
            visitId: visit.id,
            type: 'booking_confirmation',
            status: index === 3 ? 'noAccount' : 'delivered',
          },
        });
      if (index === 0) {
        const second = await prisma.visit.create({
          data: {
            clientId: client.id,
            visitCode: '9490',
            startDateTime: date,
            endDateTime: visit.endDateTime,
            issueTimeFrom: '14:00',
            issueTimeTo: '19:00',
            returnTimeUntil: '18:00',
          },
        });
        const other = await prisma.costume.create({ data: { name: 'Зайчик' } });
        await prisma.order.create({
          data: {
            visitId: second.id,
            clientId: client.id,
            childId: child.id,
            costumeId: other.id,
            startDateTime: date,
            endDateTime: second.endDateTime,
            rentPrice: 4000,
          },
        });
      }
    }
    console.log('Демо готово: broadcast-demo / broadcast-demo-2026');
  } finally {
    await prisma.$disconnect();
  }
}
void main();
