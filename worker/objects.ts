import { DurableObject } from "cloudflare:workers";
import { nextTime, reminder, type Bell } from "./bell.ts";
import { deliver, type PushKeys } from "./push.ts";

// The two things that have to be remembered between questions, each in its own small place at Cloudflare.

/** Counts tries: one of these for each email, internet address or account that is being counted. */
export class Counter extends DurableObject {
  /** Counts one, and says whether it was within `most` in the last `seconds`. One too many isn't counted. */
  async take(most: number, seconds: number): Promise<boolean> {
    const now = Date.now();
    const times = ((await this.ctx.storage.get<number[]>("times")) ?? []).filter((time) => time > now - seconds * 1000);
    if (times.length >= most) return false;
    await this.ctx.storage.put("times", [...times, now]);
    await this.ctx.storage.setAlarm(now + seconds * 1000);
    return true;
  }
  /** That last one was fine. */
  async giveBack(): Promise<void> {
    const times = (await this.ctx.storage.get<number[]>("times")) ?? [];
    await this.ctx.storage.put("times", times.slice(0, -1));
  }
  /** Nothing happened for a while: nothing is kept. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

/** One for each account: knows its phones, when to remind them and when they were last here, and wakes itself up. */
export class Bells extends DurableObject<PushKeys> {
  private async read(): Promise<Record<string, Bell>> {
    return (await this.ctx.storage.get<Record<string, Bell>>("bells")) ?? {};
  }
  private async write(bells: Record<string, Bell>): Promise<void> {
    if (!Object.keys(bells).length) return void (await this.ctx.storage.deleteAll());
    await this.ctx.storage.put("bells", bells);
    const next = Math.min(...Object.values(bells).map(({ at, zone }) => (at ? nextTime(at, zone) : Infinity)));
    if (next < Infinity) await this.ctx.storage.setAlarm(next);
    else await this.ctx.storage.deleteAlarm();
  }

  /** This phone, from now on like this. The oldest one goes when there are more than five. */
  async put(bell: Bell): Promise<void> {
    const bells = await this.read();
    delete bells[bell.push.endpoint];
    await this.write(Object.fromEntries([...Object.entries(bells).slice(-4), [bell.push.endpoint, bell]]));
  }
  async drop(endpoint?: string): Promise<void> {
    if (!endpoint) return this.write({});
    const bells = await this.read();
    delete bells[endpoint];
    await this.write(bells);
  }

  /** They just opened the app, or wrote something at `wrote`; 0 if they didn't. */
  async here(wrote: number): Promise<void> {
    const before = (await this.ctx.storage.get<number>("wrote")) ?? 0;
    // one that waited for a connection can be older than the last
    await this.ctx.storage.put({ here: Date.now(), wrote: Math.max(before, wrote) });
  }

  /** Tells every phone something, and forgets the ones that want no more. `say` picks the words, which came from the phone itself, in its language. */
  private async tell(bells: Record<string, Bell>, say: (bell: Bell) => string | null): Promise<void> {
    await Promise.all(
      Object.values(bells).map(async (bell) => {
        const text = say(bell);
        if (text && !(await deliver(this.env, bell.push, text))) delete bells[bell.push.endpoint];
      }),
    );
  }

  async closing(folder: string): Promise<void> {
    const bells = await this.read();
    await this.tell(bells, ({ closing }) => closing.replace("{folder}", () => folder));
    await this.write(bells);
  }

  async alarm(): Promise<void> {
    const bells = await this.read();
    const last = {
      wrote: await this.ctx.storage.get<number>("wrote"),
      here: await this.ctx.storage.get<number>("here"),
    };
    await this.tell(bells, (bell) => reminder(bell, last));
    await this.write(bells);
  }
}
