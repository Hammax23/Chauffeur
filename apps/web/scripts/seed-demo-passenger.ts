import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = "demo.passenger@sarjworldwide.ca";
  const password = "DemoPass123!";
  const hash = await bcrypt.hash(password, 12);

  const existing = await prisma.customer.findUnique({ where: { email } });
  if (existing) {
    await prisma.customer.update({
      where: { email },
      data: {
        password: hash,
        accountStatus: "ACTIVE",
        firstName: "Demo",
        lastName: "Passenger",
      },
    });
    console.log("UPDATED", email);
  } else {
    await prisma.customer.create({
      data: {
        firstName: "Demo",
        lastName: "Passenger",
        email,
        phone: "+14165550100",
        password: hash,
        accountStatus: "ACTIVE",
        registrationSource: "web",
      },
    });
    console.log("CREATED", email);
  }
  console.log("EMAIL", email);
  console.log("PASSWORD", password);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
