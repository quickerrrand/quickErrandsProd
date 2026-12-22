import type { INestApplicationContext } from "@nestjs/common";
import { IoAdapter } from "@nestjs/platform-socket.io";
import type { ServerOptions } from "socket.io";
import { createCorsOriginValidator } from "../../config/cors.policy";

/** Applies the validated HTTP origin policy to every Socket.IO namespace. */
export class TrackingIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly allowedOrigins: string[],
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: {
        ...(options?.cors || {}),
        origin: createCorsOriginValidator(this.allowedOrigins),
        credentials: true,
      },
    });
  }
}
