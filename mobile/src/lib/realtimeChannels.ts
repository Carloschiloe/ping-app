import type { RealtimeChannel, RealtimeChannelOptions } from '@supabase/supabase-js';
import { supabase } from './supabase';

// The Realtime library keeps ONE channel per name: asking for a name that is
// already open returns the other screen's channel, and closing it closes it
// for both. These helpers keep each screen with a channel of its own.

let count = 0;

/** A name nobody else uses. Only for database changes, where the name is free. */
export const ownTopic = (name: string) => `${name}:${++count}`;

/** For names shared with other phones (who is typing, a call): this screen takes the name over. */
export function takeChannel(topic: string, options?: RealtimeChannelOptions): RealtimeChannel {
    const other = supabase.getChannels().find((channel) => channel.topic === `realtime:${topic}`);
    if (other) void supabase.removeChannel(other);
    return supabase.channel(topic, options);
}

/** Closes a channel only if it is still the open one (closing goes by name, not by channel). */
export function releaseChannel(channel: RealtimeChannel): void {
    if (supabase.getChannels().includes(channel)) void supabase.removeChannel(channel);
}
