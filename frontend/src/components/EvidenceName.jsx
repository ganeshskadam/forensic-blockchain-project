import { suggestedName } from "./filename.mjs";

export default function EvidenceName({name}) {
  const suggestion = suggestedName(name);
  if (!suggestion) return <bdi>{name}</bdi>;
  return <span style={{overflowWrap:"anywhere"}}>
    <bdi>{suggestion}</bdi>
    <small style={{display:"block",fontSize:13,color:"#eac275"}}>
      Possible UTF-8 reading · Registered name <bdi>{name}</bdi>
    </small>
  </span>;
}
