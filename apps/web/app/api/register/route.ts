import { redirectTo } from "@/lib/redirect";

export async function POST(request: Request) {
  const form = await request.formData();
  const email = form.get("email");
  const name = form.get("name");
  const password = form.get("password");

  const authResponse = await fetch(
    `${process.env.AUTH_SERVICE_URL}/auth/register`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name, password }),
    },
  );

  if (authResponse.status === 409) {
    return redirectTo("/register?error=exists");
  }

  if (!authResponse.ok) {
    return redirectTo("/register?error=invalid");
  }

  return redirectTo("/login?registered=1");
}
