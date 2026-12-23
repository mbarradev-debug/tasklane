import { NextResponse } from "next/server";

// Redirige con una ruta relativa: el navegador la completa con el host que ya está usando.
// NextResponse.redirect() exige una URL absoluta, y dentro del contenedor request.url
// es http://0.0.0.0:3000, un host que no tiene la cookie de sesión.
// 303 (See Other): tras el POST del formulario, el navegador pide la página con GET.
export function redirectTo(path: `/${string}`) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}
