using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml.Linq;
using ClosedXML.Excel;
using ExcelDataReader;

namespace ExamenVH.Core.Import;

/// <summary>Lecture des fichiers d'import (CSV, Excel, OpenDocument) en lignes de texte, et écriture Excel.</summary>
public static class Tableaux
{
    public const long TailleMax = 10 * 1024 * 1024;
    public static readonly string[] Extensions = [".csv", ".txt", ".xlsx", ".xlsm", ".xls", ".ods"];
    public const string Filtre = "Fichiers CSV ou Excel|*.csv;*.txt;*.xlsx;*.xlsm;*.xls;*.ods|Tous les fichiers|*.*";

    static Tableaux() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public static List<List<string>> Lire(string path)
    {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        if (ext == ".pdf")
            throw new InvalidDataException("Un PDF ne peut pas être importé : enregistrez la liste au format Excel ou CSV (dans Pronote : Fichier › Imprimer › Excel).");
        var info = new FileInfo(path);
        if (info.Length > TailleMax) throw new InvalidDataException("Fichier trop volumineux (10 Mo maximum).");
        var rows = ext switch
        {
            ".csv" or ".txt" => ParseCsv(LireTexte(File.ReadAllBytes(path))),
            ".ods" => LireOds(path),
            ".xlsx" or ".xlsm" or ".xls" => LireExcel(path),
            _ => throw new InvalidDataException($"Format non pris en charge ({ext}). Utilisez un fichier CSV ou Excel."),
        };
        var res = rows.Where(r => r.Any(c => !string.IsNullOrWhiteSpace(c))).ToList();
        if (res.Count == 0) throw new InvalidDataException("Le fichier est vide.");
        return res;
    }

    /// <summary>UTF-8 si valide, sinon Windows-1252 (fichiers Excel « CSV » français).</summary>
    public static string LireTexte(byte[] bytes)
    {
        try { return new UTF8Encoding(false, true).GetString(bytes).TrimStart('﻿'); }
        catch (DecoderFallbackException) { return Encoding.GetEncoding(1252).GetString(bytes); }
    }

    /// <summary>Lecture CSV (séparateur « ; », « , » ou tabulation détecté, guillemets gérés).</summary>
    public static List<List<string>> ParseCsv(string text)
    {
        var clean = text.TrimStart('﻿');
        var first = clean.Split('\n')[0].TrimEnd('\r');
        var delim = new[] { ';', ',', '\t' }.Select(d => (d, n: first.Split(d).Length)).OrderByDescending(x => x.n).First().d;
        var rows = new List<List<string>>();
        var row = new List<string>();
        var cell = new StringBuilder();
        var quoted = false;
        for (var i = 0; i < clean.Length; i++)
        {
            var c = clean[i];
            if (quoted)
            {
                if (c == '"' && i + 1 < clean.Length && clean[i + 1] == '"') { cell.Append('"'); i++; }
                else if (c == '"') quoted = false;
                else cell.Append(c);
            }
            else if (c == '"') quoted = true;
            else if (c == delim) { row.Add(cell.ToString()); cell.Clear(); }
            else if (c is '\n' or '\r')
            {
                if (c == '\r' && i + 1 < clean.Length && clean[i + 1] == '\n') i++;
                row.Add(cell.ToString()); rows.Add(row); row = []; cell.Clear();
            }
            else cell.Append(c);
        }
        if (cell.Length > 0 || row.Count > 0) { row.Add(cell.ToString()); rows.Add(row); }
        return rows.Where(r => r.Any(x => x.Trim().Length > 0)).ToList();
    }

    private static string Cellule(object? v) => v switch
    {
        null => "",
        DateTime d => d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture),
        double x => x.ToString(CultureInfo.InvariantCulture),
        bool b => b ? "oui" : "non",
        _ => Convert.ToString(v, CultureInfo.InvariantCulture) ?? "",
    };

    /// <summary>Première feuille du classeur.</summary>
    private static List<List<string>> LireExcel(string path)
    {
        using var s = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var reader = ExcelReaderFactory.CreateReader(s);
        var rows = new List<List<string>>();
        while (reader.Read())
        {
            var r = new List<string>(reader.FieldCount);
            for (var i = 0; i < reader.FieldCount; i++) r.Add(Cellule(reader.GetValue(i)).Trim());
            rows.Add(r);
        }
        return rows;
    }

    private static readonly XNamespace Table = "urn:oasis:names:tc:opendocument:xmlns:table:1.0";
    private static readonly XNamespace Office = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
    private static readonly XNamespace TextNs = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";

    /// <summary>Première feuille d'un classeur OpenDocument (LibreOffice).</summary>
    private static List<List<string>> LireOds(string path)
    {
        using var zip = ZipFile.OpenRead(path);
        var entry = zip.GetEntry("content.xml") ?? throw new InvalidDataException("Classeur OpenDocument illisible.");
        using var st = entry.Open();
        var doc = XDocument.Load(st);
        var sheet = doc.Descendants(Table + "table").FirstOrDefault() ?? throw new InvalidDataException("Le classeur ne contient aucune feuille.");
        var rows = new List<List<string>>();
        foreach (var tr in sheet.Descendants(Table + "table-row"))
        {
            var rep = Math.Min(1000, (int?)tr.Attribute(Table + "number-rows-repeated") ?? 1);
            var r = new List<string>();
            foreach (var tc in tr.Elements().Where(e => e.Name == Table + "table-cell" || e.Name == Table + "covered-table-cell"))
            {
                var n = Math.Min(200, (int?)tc.Attribute(Table + "number-columns-repeated") ?? 1);
                var type = (string?)tc.Attribute(Office + "value-type");
                string v = type switch
                {
                    "date" => DateTime.TryParse((string?)tc.Attribute(Office + "date-value"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : "",
                    "float" or "percentage" or "currency" => (string?)tc.Attribute(Office + "value") ?? "",
                    "boolean" => (string?)tc.Attribute(Office + "boolean-value") == "true" ? "oui" : "non",
                    _ => string.Join("\n", tc.Elements(TextNs + "p").Select(p => p.Value)),
                };
                for (var i = 0; i < n; i++) r.Add(v.Trim());
            }
            while (r.Count > 0 && r[^1].Length == 0) r.RemoveAt(r.Count - 1);
            if (r.Count == 0) { if (rep > 1) continue; }
            for (var i = 0; i < rep; i++) rows.Add([.. r]);
        }
        return rows;
    }

    public sealed record Feuille(string Nom, IEnumerable<IEnumerable<object?>> Lignes);

    /// <summary>Classeur Excel simple : première ligne en gras, colonnes ajustées.</summary>
    public static void EcrireExcel(string path, params Feuille[] feuilles)
    {
        using var wb = new XLWorkbook();
        foreach (var f in feuilles)
        {
            var ws = wb.Worksheets.Add(NomFeuille(f.Nom));
            var r = 1;
            foreach (var ligne in f.Lignes)
            {
                var c = 1;
                foreach (var v in ligne)
                {
                    var cell = ws.Cell(r, c++);
                    switch (v)
                    {
                        case null: break;
                        case double d: cell.Value = d; break;
                        case int i: cell.Value = i; break;
                        case bool b: cell.Value = b ? "oui" : "non"; break;
                        default: cell.Value = Convert.ToString(v, CultureInfo.InvariantCulture); break;
                    }
                }
                r++;
            }
            if (r > 1) ws.Row(1).Style.Font.Bold = true;
            ws.Columns().AdjustToContents(1, Math.Min(r, 300), 8, 60);
        }
        wb.SaveAs(path);
    }

    private static string NomFeuille(string n)
    {
        var s = new string(n.Select(c => "[]:*?/\\".Contains(c) ? '_' : c).ToArray());
        return s.Length > 31 ? s[..31] : s.Length == 0 ? "Feuille" : s;
    }

    /// <summary>Texte CSV (séparateur « ; », UTF-8 avec BOM pour Excel).</summary>
    public static void EcrireCsv(string path, IEnumerable<IEnumerable<object?>> lignes)
    {
        static string Q(object? v)
        {
            var s = Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
            return s.IndexOfAny([';', '"', '\n', '\r']) >= 0 ? $"\"{s.Replace("\"", "\"\"")}\"" : s;
        }
        File.WriteAllText(path, string.Join("\r\n", lignes.Select(l => string.Join(";", l.Select(Q)))), new UTF8Encoding(true));
    }
}
