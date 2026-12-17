import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const row = await prisma.customer.findUnique({
    where: { email: "demo.passenger@sarjworldwide.ca" },
    select: { id: true, email: true, accountStatus: true },
  });
  console.log(row ? `OK ${row.email} ${row.accountStatus}` : "MISSING");
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
