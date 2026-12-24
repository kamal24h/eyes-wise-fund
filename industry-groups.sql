-- Run manually after EF migration. Review conflicting names first.
SELECT SectorId, COUNT(DISTINCT TRIM(SectorName)) AS NameCount
FROM Market.Symbols WHERE SectorId > 0
GROUP BY SectorId HAVING COUNT(DISTINCT NULLIF(TRIM(SectorName), N'')) <> 1;

;WITH names AS (
    SELECT DISTINCT SectorId, TRIM(SectorName) AS SectorName
    FROM Market.Symbols
    WHERE SectorId > 0 AND NULLIF(TRIM(SectorName), N'') IS NOT NULL
)
INSERT INTO Market.IndustryGroups (SectorId, SectorName)
SELECT n.SectorId, MIN(n.SectorName)
FROM names n
WHERE NOT EXISTS (SELECT 1 FROM Market.IndustryGroups g WHERE g.SectorId = n.SectorId)
GROUP BY n.SectorId HAVING COUNT(*) = 1;

SELECT COUNT(*) AS ActiveSymbols, COUNT(NULLIF(BaseVolume, 0)) AS WithBaseVolume,
 COUNT(NULLIF(TotalShares, 0)) AS WithShares, COUNT(FreeFloatPercent) AS WithFloat,
 COUNT(EstimatedEps) AS WithEPS, COUNT(SectorPe) AS WithGroupPE
FROM Market.Symbols WHERE IsActive = 1;
