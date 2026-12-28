export class CooldownManager {
  private readonly buckets = new Map<string, number>();

  private key(commandName: string, guildId: string, userId: string): string {
    return `${commandName}:${guildId}:${userId}`;
  }

  /**
   * Checks whether the user is currently on cooldown for this command in this guild.
   * Returns remaining milliseconds (0 if allowed), and records the timestamp if allowed.
   */
  public consume(
    commandName: string,
    guildId: string,
    userId: string,
    durationMs: number,
    now: number = Date.now(),
  ): number {
    if (durationMs <= 0) return 0;
    const k = this.key(commandName, guildId, userId);
    const expiresAt = this.buckets.get(k);
    if (expiresAt !== undefined && expiresAt > now) {
      return expiresAt - now;
    }
    this.buckets.set(k, now + durationMs);
    return 0;
  }

  /**
   * Inspects remaining cooldown without consuming it.
   */
  public remaining(
    commandName: string,
    guildId: string,
    userId: string,
    now: number = Date.now(),
  ): number {
    const expiresAt = this.buckets.get(this.key(commandName, guildId, userId));
    if (expiresAt === undefined || expiresAt <= now) return 0;
    return expiresAt - now;
  }

  /**
   * Removes expired entries to avoid unbounded memory growth.
   */
  public prune(now: number = Date.now()): number {
    let removed = 0;
    for (const [k, expiresAt] of this.buckets.entries()) {
      if (expiresAt <= now) {
        this.buckets.delete(k);
        removed++;
      }
    }
    return removed;
  }

  public get size(): number {
    return this.buckets.size;
  }
}
