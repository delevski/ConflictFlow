import { Logger } from '@nestjs/common';
import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin:
      process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()) ?? [
        'http://localhost:3000',
      ],
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayInit {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  afterInit() {
    this.logger.log('WebSocket gateway ready');
  }

  broadcast(event: string, payload: unknown) {
    this.server.emit(event, payload);
  }
}
