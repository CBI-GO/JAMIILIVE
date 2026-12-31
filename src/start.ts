import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

// Setting `requestMiddleware` replaces Start's default CSRF check, so it is named here.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}));
