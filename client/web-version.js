// Immutable asset URLs carry their own visual revision even after history returns to Operations.
// Direct development assets omit this optional handshake field.
export const WEB_VERSION=new URL(import.meta.url).pathname.match(/^\/v\/([a-f0-9]{20})\//)?.[1];
