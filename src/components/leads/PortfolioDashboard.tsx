"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, CalendarCheck, ChevronLeft, ChevronRight, Compass, MapPinned, RefreshCw, Search, Users } from "lucide-react";
import type { Portfolio } from "@/lib/leads/portfolio-data";
import { matches, queues, type Card, type Queue } from "@/lib/leads/portfolio";
import { cells } from "@/lib/leads/crm-cells";


const format = (n:number) => n.toLocaleString("en-IN");
const percent = (n:number,base:number) => base ? Math.round(n/base*1000)/10 : 0;
const unique = (values:string[]) => [...new Set(values)].sort();
const scroll = () => document.getElementById("portfolio-list")?.scrollIntoView({block:"start"});
const pageSize = 30;

export function PortfolioDashboard({data,initialQueue}:{data:Portfolio;initialQueue?:string}) {
  const {cards,head,today,staff,stores,canAssign}=data;
  const [queue,setQueue]=useState<Queue>(head && initialQueue && Object.hasOwn(queues,initialQueue) ? initialQueue as Queue : head?"unassigned":"all");

  const [owner,setOwner]=useState("");
  const [store,setStore]=useState("");
  const [zone,setZone]=useState("");
  const [source,setSource]=useState("");
  const [period,setPeriod]=useState("");
  const [search,setSearch]=useState("");
  const [area,setArea]=useState("");

  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState<string[]>([]);
  const [rep,setRep]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [pending,startTransition]=useTransition();
  const router=useRouter();
  const refresh=()=>startTransition(()=>router.refresh());
  const names = useMemo(()=>new Map(staff.map(p=>[p.id,p.name])),[staff]);
  const filtered = useMemo(()=>cards.filter(c=>

    (!store || (c.store||"none")===store) && (!owner || c.owners.includes(owner)) &&
    (!zone || c.zone===zone) && (!source || c.source===source) &&
    (!period || c.created>=period)),[cards,store,owner,zone,source,period]);
  const count=(key:Queue, rows=filtered)=>rows.filter(c=>matches(c,key,today)).length;
  const density = new Map<string, number>();
  for (const card of filtered) if (!card.owners.length && card.mapped)
    density.set(card.area, (density.get(card.area) ?? 0) + 1);
  const maximum = Math.max(1,...density.values());
  const pool=filtered.filter(c=>matches(c,queue,today));
  const groups = useMemo(()=>{
    const m=new Map<string,number>();
    for(const c of filtered) if(!c.owners.length) m.set(c.zone,(m.get(c.zone)??0)+1);
    return [...m].sort((a,b)=>b[1]-a[1]);
  },[filtered]);
  const rows=pool.filter(c=>(!area || area===c.area) && [c.company,c.code,c.pin,c.area].join(" ").toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a,b)=>Number(matches(b,"due",today))-Number(matches(a,"due",today)) || (a.due||"z").localeCompare(b.due||"z"));
  const last=Math.max(0,Math.ceil(rows.length/pageSize)-1);
  const current=Math.min(last,page);
  const visible=rows.slice(current*pageSize,(current+1)*pageSize);
  const picks=rows.filter(c=>selected.includes(c.id)&&c.ready);
  const eligible=staff.filter(m=>m.active && m.role==="ground_rep" && stores.some(s=>s.id===m.store_id) && picks.every(c=>!c.store||c.store===m.store_id));
  const resetList=()=>{setSearch("");setArea("");setPage(0);setSelected([]);setRep("");setMessage("");};
  function reset() { setOwner("");setZone("");setSource("");setStore("");setPeriod("");resetList();setQueue("all"); }
  function go(key:Queue) {resetList();setQueue(key);scroll();}
  async function assign(){
    if (!eligible.some(p=>p.id===rep)||!picks.length) return;
    setBusy(true);
    try{
      const res=await fetch("/api/leads/bulk-assign",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({leadIds:picks.map(c=>c.id),repId:rep,unassignedOnly:true})});
      const body=await res.json();
      if(!res.ok) throw Error(body.error);
      resetList();setMessage(body.assignedCount+" leads assigned to "+names.get(rep));refresh();
    }catch(e){setMessage(e instanceof Error?e.message:"Assignment failed");}
    finally{setBusy(false);}
  }
  const metricKeys:Queue[]=head?["all","unassigned","ready","due","booked","visited"]:["all","first","due","invite","booked","visited"];
  const people=staff.map(p=>({p,rows:filtered.filter(c=>c.owners.includes(p.id))})).filter(x=>x.rows.length||x.p.active&&["ground_rep","store_associate"].includes(x.p.role)).sort((a,b)=>b.rows.length-a.rows.length);
  const label=(c:Card)=>c.won?"Onboarded":c.closed?"Closed":c.booked?"Confirm visit":matches(c,"due",today)?"Callback due":c.visited?"Review visit":c.ready?"Assign rep":!c.owners.length && c.mapped?"Manager review":!c.mapped?"Check location":c.interest==="High"?"Invite to store":c.consulted?"Follow up":"First contact";
  return <div className="portfolio">
    <header className="pf-hero">
      <div><p><Compass size={16}/> BENGALURU / {head?"TEAM OVERVIEW":"MY WORK"}</p>
        <h1>{head?"Lead operations":"Welcome, "+data.name}</h1>
        <span>{head?"Citywide coverage across all CRM sources":"Your field and calling assignments"} · {today} IST</span>
      </div>
      <nav><button onClick={refresh} disabled={pending}><RefreshCw size={15} className={pending?"animate-spin":""}/> Refresh</button>
        {head && <Link href="/map"><MapPinned size={16}/>Lead map</Link>}{(head || staff[0]?.role !== "ground_rep") && <Link href="/leads/new">+ Add lead</Link>}</nav>
    </header>
    <div className="pf-filters">
      <select aria-label="Zone" value={zone} onChange={e=>{resetList();setZone(e.target.value);}}>
        <option value="">All zones</option>{unique(cards.map(c=>c.zone)).map(z=><option key={z}>{z}</option>)}
      </select>
      <select aria-label="Store" value={store} onChange={e=>{resetList();setStore(e.target.value);}}>
        <option value="">All showrooms</option><option value="none">No showroom</option>{stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {head && <select aria-label="Owner" value={owner} onChange={e=>{resetList();setQueue("all");setOwner(e.target.value);}}>
        <option value="">All owners</option>{staff.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>}
      <select aria-label="Source" value={source} onChange={e=>{resetList();setSource(e.target.value);}}>
        <option value="">All sources</option>{unique(cards.map(c=>c.source)).map(s=><option key={s}>{s}</option>)}
      </select>
      <label>Added since <input aria-label="Added since" type="date" max={today} value={period} onChange={e=>{resetList();setPeriod(e.target.value);}}/></label>
      <button onClick={reset}>Reset</button>
    </div>
    <div className="pf-counts">{metricKeys.map(k=><button key={k} aria-pressed={queue===k} onClick={()=>go(k)}>
      <span>{queues[k]}<ArrowUpRight size={15}/></span><strong>{format(count(k))}</strong>
      <i><i style={{width:percent(count(k),filtered.length)+"%"}}/></i>
    </button>)}</div>
    <div className="pf-grid">
      <section><h2><CalendarCheck size={18}/> Outcomes <small>Unique leads</small></h2>
        {([["Consulted",filtered.filter(c=>c.consulted).length],["Hot",filtered.filter(c=>c.interest==="High").length],
          ["Scheduled",count("booked")],["Visited",count("visited")],["Onboarded",count("won")]] as const).map(([title,n])=><div className="pf-bar" key={title}>
            <span>{title}</span><i><i style={{width:percent(n,filtered.length)+"%"}}/></i><b>{format(n)}</b><small>{percent(n,filtered.length)}%</small>
          </div>)}
        <small>Share of {format(filtered.length)} filtered leads. Outcomes can overlap. Onboarded requires an active partner.</small>
      </section>
      <section><h2><MapPinned size={18}/>{head?"Unassigned by zone":"Next steps"}<small>{head?"No field or calling owner":"Today"}</small></h2>
        {head?<div className="pf-zones">{groups.map(([z,n])=><button key={z} onClick={()=>{setZone(z);go("unassigned");}}>{z}<b>{format(n)}</b></button>)}
          {!groups.length && <p>No unassigned leads in this selection.</p>}</div>:
          (["due","invite","first","booked"] as Queue[]).map(k=><button className="pf-next" key={k} onClick={()=>go(k)}>{queues[k]}<b>{count(k)} →</b></button>)}
        {head && <small>Assignment requires a reliable business pin. Location corrections and manager review remain separate.</small>}
      </section>
    </div>
    {head && <section className="pf-density">
      <div>
        <h2>Unassigned coverage</h2>
        <p>North is at the top. Each cell shows unassigned leads in a subzone. Select a count to open its worklist.</p>
        {(["ready","review","manager"] as Queue[]).map(k=><button className="pf-next" key={k} onClick={()=>go(k)}>{queues[k]}<b>{format(count(k))} →</b></button>)}
        <small>Records without a business pin stay in location review. Colour intensity is relative to the busiest subzone.</small>
      </div>
      <div className="pf-heat">
        {[...cells].sort((a,b)=>b.north-a.north||a.west-b.west).map(cell=>{
          const n=density.get(cell.code)??0;
          const intensity=Math.sqrt(n/maximum);
          return <button key={cell.code} title={cell.code+" · "+n} disabled={!n}
            aria-label={cell.code+" · "+n+" unassigned"}
            style={{backgroundColor:n?"rgba(1,104,97,"+(.12+.88*intensity)+")":"#eef2f5",color:intensity>.53?"white":"#103546"}}
            onClick={()=>{go("unassigned");setArea(cell.code);}}>{n||"·"}</button>;
        })}
      </div>
    </section>}
    <section id="portfolio-list">
      <h2><Users size={18}/>{queues[queue]} <small>{format(rows.length)} records</small></h2>
      {area && <p>Showing {area}</p>}
      <div className="pf-controls">
        <select aria-label="Queue" value={queue} onChange={e=>go(e.target.value as Queue)}>{(Object.keys(queues) as Queue[]).filter(k=>head||!["unassigned","ready","review","manager","restored"].includes(k)).map(k=><option key={k} value={k}>{queues[k]} · {format(count(k))}</option>)}</select>
        <select aria-label="Subzone" value={area} onChange={e=>{resetList();setArea(e.target.value);}}>
          <option value="">All subzones</option>{unique(pool.map(c=>c.area)).map(z=><option key={z}>{z}</option>)}
        </select>
        <label><Search size={15}/><input placeholder="Company, code or PIN" value={search} onChange={e=>{setPage(0);setSelected([]);setSearch(e.target.value);}}/></label>
        {canAssign && <button onClick={()=>setSelected(visible.filter(c=>c.ready).map(c=>c.id))}>Pick eligible on page</button>}
      </div>
      {canAssign && picks.length>0 && <div className="pf-controls pf-picks">
        <b>{picks.length} selected</b>
        <select aria-label="Field representative" value={rep} onChange={e=>setRep(e.target.value)}><option value="">Choose field rep</option>
          {eligible.map(p=><option key={p.id} value={p.id}>{p.name} · {stores.find(s=>s.id===p.store_id)?.name}</option>)}</select>
        <button disabled={busy||pending||!eligible.some(p=>p.id===rep)} onClick={assign}>Assign to rep and base store</button>
        <button onClick={()=>setSelected([])}>Cancel</button>
      </div>}
      {message && <p role="status">{message}</p>}
      <div className="pf-table"><table><thead><tr>{canAssign&&<th>Pick</th>}<th>Lead</th><th>Area</th><th>Team owner</th><th>Interest</th><th>Next step</th></tr></thead>
        <tbody>{visible.map(c=><tr key={c.id}>
          {canAssign&&<td>{c.ready?<input type="checkbox" aria-label={"Select "+c.code} disabled={busy||pending} checked={selected.includes(c.id)} onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/>:"—"}</td>}
          <td><Link href={"/leads/"+c.id}>{c.company} ↗</Link><small>{c.code} · {c.source}</small></td>
          <td>{c.area}<small>{c.pin || "No PIN"} · {c.mapped?"Mapped":"Verify location"}</small></td>
          <td>{c.owners.map(id=>names.get(id)||"Former staff").join(" / ")||"Unassigned"}<small>{c.restored?"Restored from history":stores.find(s=>s.id===c.store)?.name}</small></td>
          <td>{c.interest||"Pending"}</td>
          <td><Link href={"/leads/"+c.id+(label(c)==="First contact"?"?open=consultation":"")}>{label(c)} →</Link><small>{c.due}</small></td>
        </tr>)}</tbody></table></div>
      {!rows.length && <p>No leads match these filters.</p>}
      <div className="pf-pages"><small>Page {current+1} of {last+1}</small><button aria-label="Previous" disabled={!current} onClick={()=>{setSelected([]);setPage(current-1);scroll();}}><ChevronLeft size={16}/></button><button aria-label="Next" disabled={current===last} onClick={()=>{setSelected([]);setPage(current+1);scroll();}}><ChevronRight size={16}/></button></div>
    </section>
    {head && <section><h2>Team performance <small>Click a name to see their work</small></h2>
      <div className="pf-table"><table><thead><tr>{["Member","Assigned","Consulted","Hot","Due","Booked","Visited","Onboarded"].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{people.map(({p,rows:list})=><tr key={p.id}><td><button onClick={()=>{setOwner(p.id);go("all");}}>{p.name} ↗</button><small>{p.active?p.role.replaceAll("_"," "):"Inactive"}</small></td>
          <td>{list.length}</td><td>{list.filter(c=>c.consulted).length}</td><td>{list.filter(c=>c.interest==="High").length}</td>
          <td>{count("due",list)}</td><td>{count("booked",list)}</td><td>{count("visited",list)}</td><td>{count("won",list)}</td></tr>)}</tbody></table></div>
      <small>Dual-owner leads appear under each responsible person and count once in city totals.</small></section>}
    <footer>Includes records inside the Bengaluru grid, city addresses or PIN matches. Locations require verification before field assignment. Counts reflect the current CRM snapshot.</footer>
  </div>;
}
