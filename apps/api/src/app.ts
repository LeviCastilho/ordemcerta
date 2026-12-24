import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { PrismaClient } from "./db";
import { errorHandler, unknownRoute } from "./errors";
import { authRoutes } from "./routes/auth";
import { customerRoutes } from "./routes/customers";
import { dashboardRoutes } from "./routes/dashboard";
import { orderRoutes } from "./routes/orders";
import { photoRoutes } from "./routes/photos";
import { publicRoutes, type PublicLimits } from "./routes/public";
import { shopRoutes } from "./routes/shop";
import { userRoutes } from "./routes/users";
import { createSession, requireOffice, requireOwner } from "./session";
import type { PhotoStorage } from "./storage";
import { webRoutes } from "./web";

export type AppOptions = {
  prisma: PrismaClient;
  storage: PhotoStorage;
  jwtSecret: string;
  webOrigin: string;
  secureCookie: boolean;
  /** Quantos proxies existem na frente da API, para o limite por IP enxergar o visitante. */
  trustProxy: number;
  /** Pasta do site gerado. Sem ela, a aplicação responde só a API. */
  webDir?: string;
  /** Enquanto a demonstração é recriada, a API espera em vez de mostrar a oficina pela metade. */
  busy?: () => Promise<unknown> | undefined;
  /** Os testes param o relógio para conferir prazos. */
  now?: () => Date;
  limits?: PublicLimits;
};

export function createApp(options: AppOptions): express.Express {
  const { prisma, storage, now = () => new Date(), limits = { page: 60, photos: 300 } } = options;
  const session = createSession(prisma, {
    secret: options.jwtSecret,
    secureCookie: options.secureCookie,
  });

  const app = express();
  app.set("trust proxy", options.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: options.webOrigin, credentials: true }));
  app.use(express.json({ limit: "50kb" }));
  app.use(cookieParser());

  if (options.webDir) {
    const web = webRoutes(options.webDir);
    app.use((req, res, next) => (/^\/api(\/|$)/.test(req.path) ? next() : web(req, res, next)));
  }

  app.use("/api", async (_req, _res, next) => {
    await options.busy?.();
    next();
  });

  app.use("/api/public", publicRoutes(prisma, storage, now, limits));
  app.use("/api", authRoutes(prisma, session));

  // Daqui para baixo, só com sessão. O mecânico alcança só as próprias ordens, sem valores.
  app.use("/api", session.require);
  app.use("/api", orderRoutes(prisma, now));
  app.use("/api/orders", photoRoutes(prisma, storage));

  // Daqui para baixo, só dono e atendente.
  app.use("/api", requireOffice);
  app.use("/api", customerRoutes(prisma));
  app.use("/api/shop", shopRoutes(prisma));

  // Daqui para baixo, só o dono.
  app.use("/api", requireOwner);
  app.use("/api/dashboard", dashboardRoutes(prisma, now));
  app.use("/api/users", userRoutes(prisma));

  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
