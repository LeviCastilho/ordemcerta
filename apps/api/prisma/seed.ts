import { createPrisma } from "../src/db";
import { readDataEnv } from "../src/env";
import { folderStorage } from "../src/storage";
import { seedDemo } from "./demo";
import { showLink } from "./show-link";

const env = readDataEnv();
const prisma = createPrisma(env.DATABASE_URL);
try {
  const token = await seedDemo(prisma, folderStorage(env.UPLOAD_DIR));
  const [orders, customers] = await Promise.all([
    prisma.serviceOrder.count(),
    prisma.customer.count(),
  ]);
  console.log(`Oficina pronta: ${customers} clientes e ${orders} ordens.`);
  showLink(token);
} finally {
  await prisma.$disconnect();
}
