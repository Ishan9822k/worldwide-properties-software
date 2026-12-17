"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Trend = { month: string; sales: number; collected: number; due: number }[];

const lakh = (v: number) => (v >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(0)}L` : `${v}`);
const tip = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 };

export function CollectionsChart({ data }: { data: Trend }) {
  return (
    <div role="img" aria-label="Bar chart comparing monthly collections against dues" className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -10, right: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" />
          <YAxis tickFormatter={lakh} tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" />
          <Tooltip contentStyle={tip} formatter={(v) => `₹${Number(v).toLocaleString("en-IN")}`} cursor={{ fill: "var(--surface-2)" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="due" name="Due" fill="var(--border)" radius={[6, 6, 0, 0]} />
          <Bar dataKey="collected" name="Collected" fill="var(--accent)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SalesTrendChart({ data }: { data: Trend }) {
  return (
    <div role="img" aria-label="Line chart of bookings per month" className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: -20, right: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" />
          <Tooltip contentStyle={tip} />
          <Line type="monotone" dataKey="sales" name="Bookings" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 4, fill: "var(--accent)", strokeWidth: 0 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
