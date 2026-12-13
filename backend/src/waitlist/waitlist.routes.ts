// "Avísame cuando salga" on vorian.app. A plain HTML form posts here (no
// scripts on the page); we keep only the email and which network the visit
// came from, and send the person back to the page with a thank-you.

import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { createRateLimitStore } from '../middleware/rateLimitStore';
import { supabaseAdmin } from '../lib/supabaseAdmin';
import { cleanOrigin } from '../legal/home';

export const WAITLIST_PATH = '/lista-espera';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function cleanEmail(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const v = value.trim().toLowerCase();
    return v.length <= 254 && EMAIL.test(v) ? v : null;
}

const limiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    store: createRateLimitStore('waitlist'),
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? 'unknown'),
    handler: (_req, res) => { res.redirect(303, '/?error=1#avisame'); },
});

export const waitlistRouter = express.Router();

waitlistRouter.post(WAITLIST_PATH, limiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const origin = cleanOrigin(body.origen);
    const back = (q: string) => `/?${q}${origin ? `&origen=${origin}` : ''}#avisame`;
    // Robots fill every field, people never see this one: thank them and store nothing.
    if (typeof body.sitio === 'string' && body.sitio.trim() !== '') {
        res.redirect(303, back('anotado=1'));
        return;
    }
    const email = cleanEmail(body.email);
    if (!email) {
        res.redirect(303, back('error=1'));
        return;
    }
    const { error } = await supabaseAdmin
        .from('waitlist')
        .upsert({ email, origin }, { onConflict: 'email', ignoreDuplicates: true });
    if (error) {
        console.error('waitlist insert failed', error.message);
        res.redirect(303, back('error=1'));
        return;
    }
    res.redirect(303, back('anotado=1'));
});
