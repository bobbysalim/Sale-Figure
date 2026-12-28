import { createClient } from "@supabase/supabase-js";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

const rl = readline.createInterface({ input: stdin, output: stdout });

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new Error("Supabase URL or Secret Key is missing.");
  }

  const email = (await rl.question("Owner Admin Email: ")).trim();
  const password = await rl.question("Owner Admin Password: ");
  const fullName = (await rl.question("Owner Admin Name: ")).trim();

  const supabase = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName }
  });

  if (error) throw error;

  const userId = data.user.id;

  const { error: profileError } = await supabase
    .from("user_profiles")
    .update({ full_name: fullName, role: "admin", is_active: true })
    .eq("id", userId);

  if (profileError) throw profileError;

  const { error: permissionError } = await supabase
    .from("user_permissions")
    .update({
      can_new_entry: true,
      can_view: true,
      can_download_report: true,
      can_modify: true,
      can_create_user: true
    })
    .eq("user_id", userId);

  if (permissionError) throw permissionError;

  console.log("\nOWNER ADMIN CREATED SUCCESSFULLY");
  console.log("Email:", email);
  console.log("Role: admin");
  console.log("All permissions enabled.");
}

main()
  .catch(error => {
    console.error("\nERROR:", error.message);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
