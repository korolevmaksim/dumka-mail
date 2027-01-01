export function Coast(){
  return <svg className="harbor-coast" viewBox="0 0 1440 74" preserveAspectRatio="none" aria-hidden="true">
  <defs>
  <linearGradient id="sky"><stop stopColor="#0d3338"/><stop offset=".35" stopColor="#16464d"/><stop offset=".53" stopColor="#38828b"/><stop offset=".655" stopColor="#efb684"/><stop offset=".805" stopColor="#326b73"/><stop offset="1" stopColor="#103638"/></linearGradient>
  <linearGradient id="water" x2="0" y2="1"><stop stopColor="#70b4af"/><stop offset="1" stopColor="#317779"/></linearGradient>
  </defs>
  <path fill="url(#sky)" d="M0 0H1440V74H0Z"/>
  <circle cx="938" cy="38" r="22" fill="#ffefb6"/>
  <path fill="#f2d3ac" opacity=".6" d="M820 24q25-4 42-1l65 2h-118M925 38h43l27 2h-82M995 21l26-4 28 1 11 4z"/>
  <path fill="#408284" d="M400 54L687 16l29 3 19-4 70 17 45 4 32 10 25-2 21 9 44-5 78-22 60 17 129 9v22H400Z"/>
  <path fill="#226267" d="M506 36L717 28l41 3 83 21 50 3 144 2 41-15 80-19 218 30 55 18H608Z"/>
  <path fill="url(#water)" d="M655 53h495v21H655Z"/>
  <path fill="#ffe1a0" d="M914 53h49l-14 2h-27zm8 4h39l-23 2h-27zm-13 6 36-2 16 2h-23l-2 1zM930 66h24l10 1h-35zm-23 4h37l-22 1z"/>
  <path d="M795 22q6-2 10 2 2-5 8-5m9-7q4-1 7 2 3-4 6-4m128 18q3-1 6 2 2-4 5-4" stroke="#15444b" strokeWidth="1.5" fill="none"/>
  <path d="M1017 53l4-29h9l3 29z" fill="#fff3cd"/><path d="M1019 36h12l1 7h-14zm0-13h13v4h-13zm0-7 6-5 7 5z" fill="#bc5035"/>
  <path d="M1020 16h11v7h-11z" fill="#173c43"/><path d="M1022 17h6v5h-6z" fill="#ffe996"/>
  <path fill="#113c42" d="M0 0h430l133 19 58 2 61 10 74 9 25 6 57 16 49 12H0zM958 74l67-16 32-1 17-11 59-10 80-36h227v74z"/>
  <path fill="#1a5155" d="M975 59l31-8 7 1 5-4 20 2 9-5 33-4 13 6-27 4-23 7z"/>
  <path fill="#0b3236" d="M478 74l137-31 81 5 69 14 55 12zm508 0 110-23 122-37 222 11v49z"/>
  </svg>
}

export function Wave() {
  return (
    <svg aria-hidden="true" viewBox="0 0 30 24" width="26" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      {[0, 6, 12].map(y => <path key={y} d={`M2 ${7+y} C11 ${10+y} 16 ${y} 28 ${4+y}`} />)}
    </svg>
  );
}
