/**
 * Fetches the title, description and picture of a public web page.
 *
 * Only http and https on their usual ports, and only public addresses: the
 * address is checked when the connection is made, on every redirect too, so a
 * link can't be used to reach the cloud's internal services.
 */
import axios from "axios";
import * as cheerio from "cheerio";
import dns from "dns";
import http from "http";
import https from "https";
import net from "net";

const blocked = new net.BlockList();
for (const [a, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4]] as [string, number][]) blocked.addSubnet(a, bits, "ipv4");

/** IPv6 is allowed only in the public range, and not where it wraps an IPv4 address. */
export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return !blocked.check(ip, "ipv4");
  if (!net.isIPv6(ip)) return false;
  const v = ip.toLowerCase();
  return /^[23][0-9a-f]{3}:/.test(v) && !v.startsWith("2002:") && !/^2001:0{0,4}:/.test(v) && !/^2001:0?db8:/.test(v);
}

export function checkUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("That is not a web address."); }
  if (!["http:", "https:"].includes(u.protocol) || u.port || u.username || u.password) throw new Error("Only ordinary web addresses work here.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error("That address is not public.");
  return u;
}

const lookup = (host: string, options: any, cb: any) =>
  dns.lookup(host, { ...options, all: true }, (err, found: any) => {
    if (err) return cb(err);
    if (!found.length || !found.every((a: any) => isPublicAddress(a.address))) return cb(new Error("That address is not public."));
    options?.all ? cb(null, found) : cb(null, found[0].address, found[0].family);
  });

const text = (v: any, max: number) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);

export async function linkPreview(raw: string) {
  const url = checkUrl(raw).toString();
  const res = await axios.get(url, {
    timeout: 6000, signal: AbortSignal.timeout(10_000), responseType: "text",
    maxRedirects: 4, maxContentLength: 3 * 1024 * 1024, proxy: false,
    httpAgent: new http.Agent({ lookup } as any), httpsAgent: new https.Agent({ lookup } as any),
    beforeRedirect: (o: any) => { checkUrl(o.href); },
    headers: { "User-Agent": "Mozilla/5.0 (compatible; Tankonomics link preview)", Accept: "text/html" },
  });
  if (!/html/i.test(String(res.headers["content-type"] || ""))) throw new Error("That link is not a web page.");
  const $ = cheerio.load(res.data);
  const og = (p: string) => $(`meta[property="og:${p}"]`).attr("content");
  return {
    title: text(og("title") || $("title").text() || url, 500),
    description: text(og("description") || $('meta[name="description"]').attr("content"), 1900),
    image: text(og("image"), 2000), source: new URL(url).hostname, url,
  };
}
