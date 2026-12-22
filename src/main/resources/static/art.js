const icons={
 house:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
 case:'M3 7h18v13H3zM9 7V4h6v3M3 12q9 4 18 0M12 12v3',
 edit:'m15 5 4 4M4 16 17 3l4 4L8 20l-5 1z',
 plane:'m3 10 7 1V5q2-6 4 0v6l7-1v3l-7 2v4l3 1v1H7v-1l3-1v-4l-7-2z',
 ride:'M3 12l2-6c.3-.8 1-1 2-1h10c1 0 1.7.2 2 1l2 6v7h-3v-2H6v2H3zM3 11h18M6 14h2m8 0h2',
 clock:'M4 5v5h5M4 10a8.5 8.5 0 1 1 1 6M12 7v5l3 2',
 wallet:'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v13a1 1 0 0 0 1 1h16V8m0 4h-5v4h5z',
 down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',back:'M20 12H4l7 7m-7-7 7-7',arrow:'M4 12h16m-6-6 6 6-6 6',
 swap:'M7 20V4L3 8m14-4v16l4-4M7 4l4 4m6 12-4-4',
 person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 21v-2a7 5 0 0 1 14 0v2z',
 pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 aim:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v4m0 14v4M1 12h4m14 0h4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 plus:'M5 12h14m-7 7V5',minus:'M5 12h14',x:'M6 6l12 12M6 18 18 6',
 check:'M5 12l5 5L20 6',money:'M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 12h.1m12 0h.1',
 wheel:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 10q9-3 18 0M4 13q5 1 6 8m10-8q-5 1-6 8M11 12h2',
 chat:'M20 16a3 3 0 0 1-3 3H9l-6 3V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3zM7 9h9M7 13h6',
 bolt:'M14 2 4 14h7l-1 8 10-12h-7z',logout:'M10 4H4v16h6M8 12h13m-5-5 5 5-5 5',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.1',star:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z'
}
export const icon=k=>`<svg class="ic ${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
export function car(tier){
 const tall=tier==='XL',black=tier==='Comfort',color=black?'#252939':tall?'#8491a6':'#e4e6eb'
 const wheel=x=>`<g transform="translate(${x} 46)"><circle r="12.5" fill="#121624"/><circle r="8.4" fill="#878e9a"/><circle r="7" fill="#454b59"/>${Array.from({length:6},(_,i)=>`<path d="M-1 0l-1-7h4L1 0" fill="#d7dce1" transform="rotate(${60*i})"/>`).join('')}<circle r="2.4" fill="#adb6bf"/></g>`
 return `<svg viewBox="0 0 162 66" class="auto" aria-hidden="true">
 <defs><linearGradient id="paint${tier}" x1="0" y1="0" x2=".08" y2="1"><stop stop-color="${color}"/><stop offset=".32" stop-color="${black?'#555c6a':'#fbfcff'}"/><stop offset=".57" stop-color="${color}"/><stop offset=".9" stop-color="${black?'#171b27':'#939bad'}"/><stop offset="1" stop-color="#343949"/></linearGradient></defs>
 <ellipse cx="81" cy="55" rx="75" ry="5" fill="#202434" opacity=".14"/>
 <path d="M7 40 9 25 ${tall?'14 10Q15 6 30 6H89Q102 7 120 23':black?'31 22Q56 8 76 10Q96 9 119 25':'29 23Q42 9 63 9H82Q94 9 116 24'} Q145 27 151 35L155 48L150 51H9L5 46Z" fill="url(#paint${tier})" stroke="#606878" stroke-width=".8"/>
 <path d="${tall?'M19 23 22 11Q40 8 86 10Q99 10 113 24Z':'M34 23Q49 12 65 12H82Q94 12 110 24Z'}" fill="#28303e"/>
 <path d="M72 12H84L106 23H99Z" fill="#495467"/>
 <path d="M68 11 67 24 67 45M34 24l8 8 5 14h63l1-22M10 29 147 31M9 47H150" fill="none" stroke="#000" stroke-opacity=".35"/>
 <path d="M68 11 66 24M37 23l77 2" fill="none" stroke="${color}" stroke-width="2"/>
 <path d="M50 28h7m20 0h7" stroke="#616776" stroke-width="2"/>
 <path d="M8 28 23 30l-4 5H8Z" fill="#d63542"/><path d="M136 31 149 34 151 38h-9Z" fill="#fffcde"/>
 <path d="M149 42h5v5h-9z" fill="#242939"/><path d="M106 24l-6-5h-6l1 6z" fill="#434b58"/>
 ${wheel(32)}${wheel(126)}</svg>`
}
