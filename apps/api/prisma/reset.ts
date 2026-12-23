import { createPrisma } from "../src/db";
import { readDataEnv } from "../src/env";
import { folderStorage } from "../src/storage";
import { resetDemo, resetRefusal } from "./demo";
import { showLink } from "./show-link";

const env = readDataEnv();
const refusal = resetRefusal(process.env.NODE_ENV, env.DATABASE_URL);
if (refusal) {
  console.error(refusal);
  process.exit(1);
}

const prisma = createPrisma(env.DATABASE_URL);
try {
  const token = await resetDemo(prisma, folderStorage(env.UPLOAD_DIR));
  console.log("Dados apagados e demonstração recriada em volta da data de hoje.");
  showLink(token);
} finally {
  await prisma.$disconnect();
}
