import { describe, expect, it } from "vitest";
import {
  guessWebsitePlatform,
  isWebsitePlatform,
  WEBSITE_PLATFORM_INFO,
  WEBSITE_PLATFORMS,
  websiteHost,
  websiteUrl,
} from "../commerce/website";

describe("Website channels", () => {
  it("reads a site's host from whatever was typed or pasted", () => {
    expect(websiteHost("kazomo.com")).toBe("kazomo.com");
    expect(websiteHost("  https://www.Kazomo.com/shop?x=1#top ")).toBe("kazomo.com");
    expect(websiteHost("http://shop.example.co.uk:8080/")).toBe("shop.example.co.uk");
    expect(websiteHost("my-store.myshopify.com")).toBe("my-store.myshopify.com");
    expect(websiteHost("WWW.EXAMPLE.COM.")).toBe("example.com");
    // An address in another script is kept in the form browsers send.
    expect(websiteHost("https://münchen.example")).toBe("xn--mnchen-3ya.example");
  });

  it("keeps www out, so one site can't be added twice, and keeps other subdomains", () => {
    expect(websiteHost("www.example.com")).toBe(websiteHost("example.com"));
    expect(websiteHost("shop.example.com")).not.toBe(websiteHost("example.com"));
  });

  it("turns away what isn't a public site address", () => {
    for (const bad of [
      "",
      "   ",
      "localhost",
      "my shop.com",
      "192.168.1.10",
      "https://127.0.0.1/shop",
      "ftp://example.com",
      "mailto:me@example.com",
      "example",
      "-bad-.com",
      "example.c",
      `${"a".repeat(64)}.com`,
    ]) {
      expect(websiteHost(bad), bad).toBeNull();
    }
  });

  it("names what runs a site, and says how each one's orders come in", () => {
    expect([...WEBSITE_PLATFORMS]).toEqual(["shopify", "woocommerce", "custom"]);
    for (const p of WEBSITE_PLATFORMS) {
      expect(WEBSITE_PLATFORM_INFO[p].label).toBeTruthy();
      expect(WEBSITE_PLATFORM_INFO[p].orders.length).toBeGreaterThan(40);
    }
    expect(isWebsitePlatform("woocommerce")).toBe(true);
    expect(isWebsitePlatform("magento")).toBe(false);
    expect(isWebsitePlatform(null)).toBe(false);
  });

  it("knows a myshopify.com address is a Shopify store", () => {
    expect(guessWebsitePlatform("my-store.myshopify.com")).toBe("shopify");
    expect(guessWebsitePlatform("kazomo.com")).toBeNull();
    expect(websiteUrl("kazomo.com")).toBe("https://kazomo.com");
  });
});
