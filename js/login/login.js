/* ============================================================
   Lógica de la pantalla de login (versión del equipo, corregida).
   El formulario YA NO recarga: preventDefault antes de validar.
   main.js importa este módulo DESPUÉS de inicializar la BD.
   ============================================================ */

import { validarDatos } from "./loginSQL.js";

const formulario = document.querySelector(".panel-formulario form.formulario");
const usuarioInput = document.getElementById("usuarioN");
const claveInput = document.getElementById("password");
const aviso = document.querySelector(".alerta-error");

formulario?.addEventListener("submit", async function (evento) {
  evento.preventDefault();          // clave: evita el refresh de la página

  const usuario = usuarioInput?.value.trim() || "";
  const password = claveInput?.value || "";

  aviso?.classList.add("oculto");
  usuarioInput?.classList.remove("error");
  claveInput?.classList.remove("error");

  if (!usuario || !password) {
    if (aviso) aviso.classList.remove("oculto");
    if (!usuario) usuarioInput?.classList.add("error");
    if (!password) claveInput?.classList.add("error");
    return;
  }

  try {
    const valido = await validarDatos(usuario, password);
    if (valido) {
      /* Estamos en pages/, así que dashboard.html es hermano de login.html. */
      window.location.href = "dashboard.html";
    } else {
      if (aviso) {
        aviso.textContent = "Usuario o contraseña incorrectos.";
        aviso.classList.remove("oculto");
      }
    }
  } catch (error) {
    console.error("[KamiKōbō] Error en login:", error);
    if (aviso) {
      aviso.textContent = "No se pudo iniciar sesión. Revisa la consola.";
      aviso.classList.remove("oculto");
    }
  }
});
