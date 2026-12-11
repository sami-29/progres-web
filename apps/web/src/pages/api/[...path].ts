import type { APIRoute } from 'astro'
import { createApiRoute } from '../../server/apiRoute'

// Every other page stays prerendered: only this route runs on demand (ADR 0001, ADR 0002).
export const prerender = false

export const ALL: APIRoute = createApiRoute()
