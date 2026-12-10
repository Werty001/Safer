import { Controller, Get } from '@nestjs/common';
import { DbService } from './db.service';
import { NoThrottle } from './throttle';

@NoThrottle()
@Controller()
export class AppController {
  constructor(private db: DbService) {}

  @Get('health')
  async health() {
    await this.db.query('SELECT 1');
    return { status: 'ok' };
  }
}
