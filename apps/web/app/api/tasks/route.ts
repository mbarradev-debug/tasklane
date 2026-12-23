import { cookies } from "next/headers";
import { redirectTo } from "@/lib/redirect";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("token")?.value;

  if (!token) {
    return redirectTo("/login");
  }

  const form = await request.formData();
  const title = form.get("title");

  const tasksResponse = await fetch(`${process.env.TASKS_SERVICE_URL}/tasks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title }),
  });

  if (tasksResponse.status === 401) {
    return redirectTo("/login");
  }

  if (!tasksResponse.ok) {
    return redirectTo("/tasks?error=invalid");
  }

  return redirectTo("/tasks");
}
