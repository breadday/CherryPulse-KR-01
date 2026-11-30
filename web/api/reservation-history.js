const {history}=require("../lib/paper-orders");
const {claimRpc}=require("../lib/manual-paper-order");
const {reconcile}=require("../lib/reservation-paper-order");

module.exports=async function reservationHistory(req,res) {
  res.setHeader("Cache-Control","no-store");
  if (req.method!=="POST") return res.status(405).end();
  const key=req.body?.key;
  if (typeof key!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) return res.status(400).end();
  const poll=data=>claimRpc(req,"cp_poll_paper",{p_session:undefined,p_key:key,p_data:data});
  try {
    const record=await poll(null);
    if (!record.details) return res.status(record.status || 409).end();
    const {observation}=reconcile(record,await history());
    if (observation) {
      const saved=await poll(observation);
      if (!saved.ok) return res.status(saved.status || 502).end();
    }
    return res.status(204).end();
  } catch {return res.status(503).end();}
};
