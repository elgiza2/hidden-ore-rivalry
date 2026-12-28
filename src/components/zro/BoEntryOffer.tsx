import EntryOfferPopup from "./EntryOfferPopup";
import { useZro } from "@/hooks/use-zro";
import { MINER_PASS_ENTRY_PRICE_GRAM, MINER_PASS_PRICE_GRAM, MINER_PASS_DAYS } from "@/lib/boo-economy";
export default function BoEntryOffer() {
  const { me } = useZro();
  return <EntryOfferPopup eligible={!!me?.minerPassEntryEligible} storageKey="bo_entry_offer_day" to="/"
    title="Miner Pass — 90% off your first one"
    body={`Your first Miner Pass is ${MINER_PASS_ENTRY_PRICE_GRAM} GRAM instead of ${MINER_PASS_PRICE_GRAM} GRAM for ${MINER_PASS_DAYS} days: gold mine frame and longer mining storage. One per account, until January 4. Renewals pay the normal ${MINER_PASS_PRICE_GRAM} GRAM.`}
    cta={`Get it for ${MINER_PASS_ENTRY_PRICE_GRAM} GRAM`} />;
}
