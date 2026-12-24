import dotenv from "dotenv";
import { basePrisma as prisma } from "../src/lib/prisma";
import { seedTransactions } from "./seeds/seedTransactions";
import { seedUsers } from "./seeds/seedUsers";

dotenv.config();

async function main() {
  console.info("Seeding Prudent Monitoring database...");

  const accounts = await seedUsers(prisma);
  await seedTransactions(prisma, accounts);

  console.info("All seeders complete.");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
