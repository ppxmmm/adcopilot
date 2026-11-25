const cordUnder='M218 236 C257 235 253 276 322 276 C386 276 395 245 454 245 C516 245 530 278 593 278 C659 278 683 257 741 257 C796 257 826 277 880 277 C929 277 950 250 983 250 C1001 250 1011 261 1026 260 Q1036 260 1044 247';
const cordAcross='M218 236 C262 236 268 167 322 162 S398 199 455 195 S542 151 613 172 S701 209 767 190 S847 151 908 174 S986 199 1010 178 S1030 183 1045 173';

export default function Wordmark({decorative=false,variant='under'}) {
  return <span className="wordmark">
    <svg className="wordmark-cord" viewBox="52 58 1005 230" aria-hidden="true" fill="none" stroke="#086181" strokeWidth="7" strokeLinecap="round">
      {variant==='across'
        ? <path className="wordmark-cord-across" d={cordAcross} pathLength="1"/>
        : <path className="wordmark-cord-under" d={cordUnder} pathLength="1"/>}
    </svg>
    <img src="/ad-copilot-cord-base.png" width="1005" height="230" alt={decorative?'':'AD Copilot'}/>
  </span>;
}
