import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("EvidenceRegistrationModule", (m) => {
  const evidenceRegistration = m.contract("EvidenceRegistration");

  return { evidenceRegistration };
});
