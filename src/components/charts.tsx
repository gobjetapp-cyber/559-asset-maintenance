"use client";
// Biểu đồ dùng chung (Recharts). Màu theo bảng đã kiểm định mù màu: xanh dương, cam, xanh ngọc.
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { money, moneyShort } from "@/lib/format";

export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "#16a34a",
  MAINTENANCE: "#d97706",
  BROKEN: "#dc2626",
  STOPPED: "#64748b",
  DISPOSED: "#a1a1aa",
};
const axis = { fontSize: 11, fill: "#64748b" };
const grid = <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />;
const moneyTip = (v: unknown) => money(Number(v));

type Series = { key: string; name: string; color?: string };

export function MoneyBarChart({
  data, xKey, series, stacked, height = 260,
}: { data: Record<string, unknown>[]; xKey: string; series: Series[]; stacked?: boolean; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        {grid}
        <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => moneyShort(Number(v))} width={52} />
        <Tooltip formatter={moneyTip} cursor={{ fill: "#f1f5f9" }} />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />}
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.name}
            fill={s.color ?? SERIES[i]}
            stackId={stacked ? "a" : undefined}
            radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]) : [4, 4, 0, 0]}
            stroke="#fff"
            strokeWidth={stacked ? 1 : 0}
            maxBarSize={36}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function HBarChart({
  data, labelKey, valueKey, valueName, isMoney, height, color = SERIES[0],
}: { data: Record<string, unknown>[]; labelKey: string; valueKey: string; valueName: string; isMoney?: boolean; height?: number; color?: string }) {
  const h = height ?? Math.max(160, data.length * 30 + 30);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 4, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
        <XAxis type="number" tick={axis} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={isMoney ? (v) => moneyShort(Number(v)) : undefined} />
        <YAxis type="category" dataKey={labelKey} tick={{ ...axis, fill: "#334155" }} tickLine={false} axisLine={false} width={130} />
        <Tooltip formatter={isMoney ? moneyTip : (v) => String(v)} cursor={{ fill: "#f1f5f9" }} />
        <Bar dataKey={valueKey} name={valueName} fill={color} radius={[0, 4, 4, 0]} maxBarSize={20} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DonutChart({ data, height = 240, money: isMoney }: { data: { name: string; value: number; color: string }[]; height?: number; money?: boolean }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={1} stroke="#fff" strokeWidth={2}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Pie>
        <Tooltip formatter={(v) => `${isMoney ? money(Number(v)) : v} (${total ? Math.round((Number(v) / total) * 100) : 0}%)`} />
        <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" formatter={(v, e) => { const n = (e.payload as { value?: number })?.value ?? 0; return `${v}: ${isMoney ? moneyShort(n) : n}`; }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function SimpleLineChart({
  data, xKey, series, height = 240, unit,
}: { data: Record<string, unknown>[]; xKey: string; series: Series[]; height?: number; unit?: string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} />
        <YAxis tick={axis} tickLine={false} axisLine={false} width={44} />
        <Tooltip formatter={(v) => `${Number(v).toLocaleString("vi-VN")}${unit ?? ""}`} />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />}
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color ?? SERIES[i]} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
