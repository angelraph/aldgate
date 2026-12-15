"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { L } from "@/lib/lang";
import { PUBKEY, savedNodeKey, sessions, type Session } from "@/lib/app";
import { NodeGate } from "@/components/app/NodeGate";
import { useAgents } from "@/lib/memberAgent";

export function Mine() {
  // With the wallet open, every circle here is worked in the background:
  // a pot waiting for this member is collected the moment they come back.
  useAgents();
  const [list, setList] = useState<Session[]>([]);
  const [key, setKey] = useState("");
  useEffect(() => {
    setList(sessions());
    setKey(savedNodeKey());
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow text-jade"><L id="Arisanku" en="My circles" /></p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl"><L id="Arisan di perangkat ini" en="Circles on this device" /></h1>
        <p className="mt-2 text-muted"><L id="Aldgate tidak punya akun dan kata sandi. Keanggotaanmu disimpan di perangkat ini, dan uangmu ada di node-mu." en="Aldgate has no accounts or passwords. Your memberships live on this device, and your money lives on your node." /></p>
      </div>

      {list.length > 0 && <NodeGate compact />}

      {list.length === 0 ? (
        <div className="card p-6">
          <p><L id="Belum ada arisan di perangkat ini." en="No circles on this device yet." /></p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/buat" className="btn btn-primary h-10 text-sm"><L id="Buat arisan" en="Start a circle" /></Link>
            <Link href="/coba" className="btn btn-ghost h-10 text-sm"><L id="Coba dulu" en="Try it first" /></Link>
          </div>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map((s) => (
            <li key={s.circleId}>
              <Link href={s.treasurer ? `/l/${s.circleId}/bendahara` : `/l/${s.circleId}`} className="card block p-5 transition hover:border-ink">
                <p className="font-bold">{s.circleName}</p>
                <p className="mt-1 text-sm text-muted">{s.name}{s.treasurer && <> · <L id="bendahara" en="treasurer" /></>}</p>
                <p className="hash mt-2 text-xs text-muted">{s.circleId}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {PUBKEY.test(key) && (
        <div className="rounded-3xl bg-forest p-6 text-white">
          <p className="eyebrow text-brass"><L id="Rapor" en="Track record" /></p>
          <p className="mt-2 text-lg font-bold"><L id="Riwayat setoranmu, bisa dibagikan" en="Your payment history, shareable" /></p>
          <p className="mt-1 text-sm text-white/70"><L id="Dihitung dari catatan berantai setiap arisan yang kamu ikuti. Tunjukkan saat mau bergabung ke arisan baru." en="Computed from the chained record of every circle you are in. Show it when joining a new circle." /></p>
          <Link href={`/rapor/${key}`} className="btn mt-4 h-10 bg-white text-sm text-ink"><L id="Buka raporku" en="Open my report" /></Link>
        </div>
      )}
    </div>
  );
}
