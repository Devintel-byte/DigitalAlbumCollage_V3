import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) before bootstrapping the host.");
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function bootstrapOwner(email: string, password: string) {
  let existingUser: { id: string } | undefined;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not find the host account: ${error.message}`);
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) {
      existingUser = match;
      break;
    }
    if (data.users.length < 1000) break;
  }

  const userResult = existingUser
    ? await supabase.auth.admin.updateUserById(existingUser.id, { password, email_confirm: true })
    : await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (userResult.error) throw new Error(`Could not create the host account: ${userResult.error.message}`);
  const user = userResult.data.user;
  if (!user) throw new Error("Supabase did not return the host account after creation.");

  const { error } = await supabase.from("admins").upsert(
    { auth_user_id: user.id, email, role: "owner" },
    { onConflict: "auth_user_id" },
  );
  if (error) throw new Error(`Could not grant host access: ${error.message}`);
  console.log("Owner account is ready. Sign in at /admin using ADMIN_EMAIL and ADMIN_PASSWORD.");
}

async function bootstrapAdmin() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env.local before bootstrapping the host.");
  }
  if (adminPassword.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters.");
  await bootstrapOwner(adminEmail, adminPassword);
}

bootstrapAdmin().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
