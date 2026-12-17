"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  removeAmazonAccountAction,
  removeChannelAction,
  setChannelActiveAction,
  setChannelShipsFromStockAction,
} from "../../actions";

/** Switches a channel on or off; switched-off channels keep their history. */
export function ChannelSwitch({
  slug,
  channel,
  label,
  hint,
  canManage,
}: {
  slug: string;
  channel: { id: string; isActive: boolean };
  label: string;
  hint: string;
  canManage: boolean;
}) {
  const [pending, start] = useTransition();
  const id = `channel-${channel.id}`;
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="font-medium text-sm">
          {label}
        </label>
        <p className="text-muted-foreground text-xs leading-relaxed">{hint}</p>
      </div>
      {pending ? <Spinner className="mt-0.5 text-muted-foreground" /> : null}
      <Switch
        id={id}
        checked={channel.isActive}
        disabled={!canManage || pending}
        aria-label={label}
        onCheckedChange={(on) =>
          start(async () => {
            const result = await setChannelActiveAction(slug, channel.id, on);
            if (!result.ok) return void toast.error(result.message);
            toast.success(on ? "Switched on" : "Switched off", {
              description: on ? undefined : "It keeps its history.",
            });
          })
        }
      />
    </div>
  );
}

/** Whether its orders go out of your stock; off for a dropship channel (a partner ships). */
export function StockSwitch({
  slug,
  channel,
  canManage,
}: {
  slug: string;
  channel: { id: string; shipsFromStock: boolean };
  canManage: boolean;
}) {
  const [pending, start] = useTransition();
  const [on, setOn] = useState(channel.shipsFromStock);
  const id = `stock-${channel.id}`;
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="font-medium text-sm">
          Ships from your stock
        </label>
        <p className="text-muted-foreground text-xs leading-relaxed">
          {on
            ? "Its orders take units out of your stock lots, at cost, in cost of goods sold."
            : "Dropship: a partner ships its orders and you pay as you go, so cost of goods sold, Stock and Reorder leave them out."}
        </p>
      </div>
      {pending ? <Spinner className="mt-0.5 text-muted-foreground" /> : null}
      <Switch
        id={id}
        checked={on}
        disabled={!canManage || pending}
        aria-label="Ships from your stock"
        onCheckedChange={(next) =>
          start(async () => {
            const result = await setChannelShipsFromStockAction(slug, channel.id, next);
            if (!result.ok) return void toast.error(result.message);
            setOn(next);
            toast.success(next ? "Ships from your stock" : "Dropship", {
              description: next
                ? "Its orders count in cost of goods sold."
                : "Its orders are left out of cost of goods sold and stock.",
            });
          })
        }
      />
    </div>
  );
}

/**
 * Removing a Noon or Walmart country, an eBay site or a website added by mistake, with what was brought in for it. While
 * something of it is in the books (`blocked`), the button stays off and says what to take out.
 */
export function RemoveChannel({
  slug,
  channel,
  blocked,
}: {
  slug: string;
  channel: { id: string; name: string; kind: "noon" | "ebay" | "walmart" | "website" };
  /** Why it can't go yet ("2 posted Noon months"), or null when it can. */
  blocked: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const brought =
    channel.kind === "noon"
      ? "Noon transactions"
      : channel.kind === "ebay"
        ? "eBay transactions and payouts"
        : "SKU links";
  const remove = () =>
    start(async () => {
      const result = await removeChannelAction(slug, channel.id);
      if (!result.ok) return void toast.error(result.message);
      toast.success(`${result.name} removed`, {
        description: "Nothing brought in for it counts anywhere now.",
      });
      setOpen(false);
      router.push(`/o/${slug}/commerce/channels`);
    });
  return (
    <div className="flex flex-wrap items-start gap-3 border-t pt-4">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-sm">Remove {channel.name}</p>
        <p className="text-muted-foreground text-xs leading-relaxed">
          {blocked
            ? `It still has ${blocked} in your books. Take ${blocked.includes(" and ") ? "them" : "it"} out first, then it can be removed.`
            : `For a channel added by mistake: its orders and ${brought} go with it, and stop counting in Channel profit and stock. To stop selling there, switch it off instead.`}
        </p>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" disabled={Boolean(blocked)}>
            <Trash2 />
            Remove channel
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {channel.name}?</DialogTitle>
            <DialogDescription>
              Its orders, {brought}, stock movements and SKU links are deleted, and it leaves
              Channel profit. Your books don't change: nothing of it is in them. This can't be
              undone, but you can add the channel again and bring its data back in.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={pending}>
              {pending ? <Spinner /> : <Trash2 />}
              Remove channel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const counted = (n: number, one: string, many = `${one}s`) =>
  n ? [`${n.toLocaleString("en")} ${n === 1 ? one : many}`] : [];

/**
 * Removing an Amazon account connected to the wrong company: every marketplace on it, and
 * everything brought in for them. Marketplaces don't go one at a time (Amazon would list them
 * again). While anything of it is in the books, it says what to take out, and where.
 */
export function RemoveAmazonAccount({
  slug,
  account,
  blockers,
  contents,
}: {
  slug: string;
  account: { id: string; name: string; marketplaces: string[]; anyActive: boolean };
  blockers: { settlements: number; reconciled: number; cogsMonths: number };
  contents: {
    orders: number;
    settlements: number;
    reviewRequests: number;
    listingWatches: number;
    skuLinks: number;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const blocked = blockers.settlements + blockers.cogsMonths > 0;
  const names = new Intl.ListFormat("en", { type: "conjunction" }).format(account.marketplaces);
  const gone = [
    ...counted(contents.orders, "order"),
    ...counted(contents.settlements, "settlement"),
    ...counted(contents.reviewRequests, "review request"),
    ...counted(contents.listingWatches, "listing watch", "listing watches"),
    ...counted(contents.skuLinks, "SKU link"),
  ];
  const remove = () =>
    start(async () => {
      const result = await removeAmazonAccountAction(slug, account.id);
      if (!result.ok) return void toast.error(result.message);
      toast.success("Amazon account removed", {
        description: "Nothing brought in from it counts anywhere now.",
      });
      setOpen(false);
      router.push(`/o/${slug}/commerce/channels`);
    });
  return (
    <section
      aria-labelledby="remove-account-heading"
      className="flex flex-wrap items-start gap-3 rounded-2xl border bg-card px-5 py-5 shadow-xs"
    >
      <div className="min-w-0 flex-1 basis-64">
        <h2 id="remove-account-heading" className="font-semibold">
          Remove this Amazon account
        </h2>
        <p className="text-muted-foreground text-sm">
          For an account connected to the wrong company. {names || "Its marketplaces"} and
          everything brought in from them go with it. To stop selling there, switch the marketplace
          off instead.
        </p>
        {blocked ? (
          <div className="mt-3 grid gap-2 rounded-xl bg-warning/10 px-4 py-3 text-sm">
            <p className="font-medium">Some of it is in your books. Take that out first:</p>
            <ul className="grid list-disc gap-1.5 ps-4">
              {account.anyActive ? (
                <li>Switch its marketplaces off, so settlements don't post again by themselves.</li>
              ) : null}
              {blockers.settlements ? (
                <li>
                  <Link
                    href={`/o/${slug}/commerce/settlements`}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {counted(blockers.settlements, "posted settlement")}
                  </Link>
                  : open each one, unmatch its deposit, then choose Take out of books.
                  {blockers.reconciled
                    ? ` ${blockers.reconciled} ${blockers.reconciled === 1 ? "has a deposit" : "have deposits"} on a finished bank reconciliation: Take out of books can leave that deposit as it is.`
                    : ""}
                </li>
              ) : null}
              {blockers.cogsMonths ? (
                <li>
                  <Link
                    href={`/o/${slug}/inventory/cogs`}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {counted(blockers.cogsMonths, "posted cost of goods sold month")}
                  </Link>
                  : undo them, newest first.
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" disabled={blocked}>
            <Trash2 />
            Remove account
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {account.name}?</DialogTitle>
            <DialogDescription>
              {gone.length
                ? `This deletes ${new Intl.ListFormat("en", { type: "conjunction" }).format(gone)}, with ad spend, stock movements and the saved credentials.`
                : "This deletes its marketplaces and the saved credentials."}{" "}
              Your books, products, purchase orders and issued invoices don't change. This can't be
              undone. Connecting the account again brings back what Amazon still has, but not your
              listing watches, SKU links or review request history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={pending}>
              {pending ? <Spinner /> : <Trash2 />}
              Remove account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
