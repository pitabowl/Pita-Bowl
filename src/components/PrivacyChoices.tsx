"use client";

import { useEffect, useState } from "react";
import { ADS_OPT_OUT_COOKIE } from "@/config/analytics";
import { Button } from "@/components/ui/button";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function isOptedOut(): boolean {
  return document.cookie.split("; ").some((c) => c.startsWith(`${ADS_OPT_OUT_COOKIE}=`));
}

/**
 * Lets a visitor turn advertising tracking (Meta Pixel / Conversions API) off
 * or back on. The choice is stored in a first-party cookie for one year.
 */
export function PrivacyChoices() {
  const [ready, setReady] = useState(false);
  const [optedOut, setOptedOut] = useState(false);
  const [gpc, setGpc] = useState(false);

  useEffect(() => {
    setOptedOut(isOptedOut());
    setGpc(navigator.globalPrivacyControl === true);
    setReady(true);
  }, []);

  function optOut() {
    document.cookie = `${ADS_OPT_OUT_COOKIE}=1; path=/; max-age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
    setOptedOut(true);
  }

  function optIn() {
    document.cookie = `${ADS_OPT_OUT_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
    setOptedOut(false);
  }

  if (!ready) return null;

  if (gpc) {
    return (
      <p className="rounded-2xl border border-border/50 bg-muted/30 p-5 text-base text-foreground">
        Your browser is sending a Global Privacy Control signal, so advertising tracking is
        already turned off for you on this site.
      </p>
    );
  }

  return (
    <div className="rounded-2xl border border-border/50 bg-muted/30 p-5">
      <p className="text-base text-foreground mb-4">
        {optedOut
          ? "Advertising tracking is turned off for this browser."
          : "Advertising tracking is currently on for this browser."}
      </p>
      {optedOut ? (
        <Button type="button" variant="outline" onClick={optIn}>
          Turn advertising tracking back on
        </Button>
      ) : (
        <Button type="button" onClick={optOut}>
          Turn off advertising tracking
        </Button>
      )}
    </div>
  );
}
