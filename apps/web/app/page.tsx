import { cookies } from "next/headers";
import { redirect } from "next/navigation";

// La portada no muestra nada: con sesión va a las tareas, sin sesión al login.
// Si el token venció, /tasks recibe un 401 y envía al login.
export default async function Home() {
  const cookieStore = await cookies();
  redirect(cookieStore.has("token") ? "/tasks" : "/login");
}
