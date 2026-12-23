import { redirectTo } from "@/lib/redirect";

export function POST() {
  const response = redirectTo("/login");
  response.cookies.delete({ name: "token", path: "/" });
  return response;
}
