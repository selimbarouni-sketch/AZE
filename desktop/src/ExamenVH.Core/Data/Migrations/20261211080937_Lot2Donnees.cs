using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ExamenVH.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class Lot2Donnees : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Accent",
                table: "Etablissements",
                type: "TEXT",
                maxLength: 20,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "AutresParametres",
                table: "Etablissements",
                type: "TEXT",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "DateImpression",
                table: "Etablissements",
                type: "TEXT",
                maxLength: 60,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "IntituleEvaluation",
                table: "Etablissements",
                type: "TEXT",
                maxLength: 120,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Theme",
                table: "Etablissements",
                type: "TEXT",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "TypeEvaluation",
                table: "Etablissements",
                type: "TEXT",
                maxLength: 80,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "VisaLibelle",
                table: "Etablissements",
                type: "TEXT",
                maxLength: 120,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "VisaMasque",
                table: "Etablissements",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "Amenagements",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Code = table.Column<string>(type: "TEXT", maxLength: 30, nullable: false),
                    Nom = table.Column<string>(type: "TEXT", maxLength: 120, nullable: false),
                    Couleur = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    Extra = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Amenagements", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Eleves",
                columns: table => new
                {
                    SessionId = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Id = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Nom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Prenom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Classe = table.Column<string>(type: "TEXT", maxLength: 50, nullable: false),
                    Sexe = table.Column<string>(type: "TEXT", maxLength: 5, nullable: false),
                    Mef = table.Column<string>(type: "TEXT", maxLength: 60, nullable: true),
                    Anonymat = table.Column<string>(type: "TEXT", maxLength: 60, nullable: true),
                    TiersTemps = table.Column<bool>(type: "INTEGER", nullable: false),
                    TiersTempsAncien = table.Column<bool>(type: "INTEGER", nullable: true),
                    Labels = table.Column<string>(type: "TEXT", nullable: true),
                    Notes = table.Column<string>(type: "TEXT", nullable: false),
                    NotesAnnuelles = table.Column<string>(type: "TEXT", nullable: true),
                    Specialite = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    Specialite1 = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    Specialite2 = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    ChoixSpecialite = table.Column<string>(type: "TEXT", nullable: true),
                    ProfRepetiteur = table.Column<string>(type: "TEXT", maxLength: 120, nullable: true),
                    Ine = table.Column<string>(type: "TEXT", maxLength: 60, nullable: true),
                    Epreuves = table.Column<string>(type: "TEXT", nullable: true),
                    Dispenses = table.Column<string>(type: "TEXT", nullable: true),
                    DateNaissance = table.Column<string>(type: "TEXT", maxLength: 10, nullable: true),
                    OralLangue = table.Column<string>(type: "TEXT", maxLength: 20, nullable: true),
                    Extra = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Eleves", x => new { x.SessionId, x.Id });
                });

            migrationBuilder.CreateTable(
                name: "Enseignants",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    IdNumerique = table.Column<bool>(type: "INTEGER", nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Civ = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Nom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Prenom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Matiere = table.Column<string>(type: "TEXT", maxLength: 120, nullable: false),
                    NoHSE = table.Column<bool>(type: "INTEGER", nullable: true),
                    Disponibilite = table.Column<string>(type: "TEXT", maxLength: 20, nullable: true),
                    PlagesDisponibilite = table.Column<string>(type: "TEXT", nullable: true),
                    Indisponibilites = table.Column<string>(type: "TEXT", nullable: true),
                    IndisponibilitesHebdo = table.Column<string>(type: "TEXT", nullable: true),
                    MaxSurveillances = table.Column<int>(type: "INTEGER", nullable: true),
                    Classes = table.Column<string>(type: "TEXT", nullable: true),
                    Fonctions = table.Column<string>(type: "TEXT", maxLength: 200, nullable: true),
                    ExcluAutoPlanning = table.Column<bool>(type: "INTEGER", nullable: true),
                    Email = table.Column<string>(type: "TEXT", maxLength: 200, nullable: true),
                    Edt = table.Column<string>(type: "TEXT", nullable: true),
                    Extra = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Enseignants", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Epreuves",
                columns: table => new
                {
                    SessionId = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Id = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Nom = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Date = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Heure = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    HeureTT = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    DureeStd = table.Column<double>(type: "REAL", nullable: false),
                    DureeTT = table.Column<double>(type: "REAL", nullable: false),
                    Creneaux = table.Column<string>(type: "TEXT", nullable: false),
                    Specialite = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    Categorie = table.Column<string>(type: "TEXT", maxLength: 10, nullable: true),
                    SalleImposee = table.Column<string>(type: "TEXT", maxLength: 100, nullable: true),
                    ExcluAutoPlanning = table.Column<bool>(type: "INTEGER", nullable: true),
                    Discipline = table.Column<string>(type: "TEXT", maxLength: 80, nullable: true),
                    NumeroSpecialite = table.Column<int>(type: "INTEGER", nullable: true),
                    Classes = table.Column<string>(type: "TEXT", nullable: true),
                    Extra = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Epreuves", x => new { x.SessionId, x.Id });
                });

            migrationBuilder.CreateTable(
                name: "Salles",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    IdNumerique = table.Column<bool>(type: "INTEGER", nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Nom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Capacite = table.Column<int>(type: "INTEGER", nullable: false),
                    IsTT = table.Column<bool>(type: "INTEGER", nullable: false),
                    IsAmen = table.Column<bool>(type: "INTEGER", nullable: false),
                    NbSurv = table.Column<int>(type: "INTEGER", nullable: true),
                    IsSpecial = table.Column<bool>(type: "INTEGER", nullable: true),
                    LayoutCols = table.Column<int>(type: "INTEGER", nullable: true),
                    Accessible = table.Column<bool>(type: "INTEGER", nullable: true),
                    Contraintes = table.Column<string>(type: "TEXT", maxLength: 300, nullable: true),
                    Niveaux = table.Column<string>(type: "TEXT", nullable: true),
                    Extra = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Salles", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Sessions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Libelle = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Annee = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    TypeExamen = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Statut = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    DateDebut = table.Column<string>(type: "TEXT", maxLength: 10, nullable: true),
                    DateFin = table.Column<string>(type: "TEXT", maxLength: 10, nullable: true),
                    Extra = table.Column<string>(type: "TEXT", nullable: true),
                    Donnees = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Sessions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "StageCandidats",
                columns: table => new
                {
                    SessionId = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Id = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Ordre = table.Column<int>(type: "INTEGER", nullable: false),
                    Nom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Prenom = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Classe = table.Column<string>(type: "TEXT", maxLength: 50, nullable: false),
                    Intitule = table.Column<string>(type: "TEXT", maxLength: 300, nullable: false),
                    DateNaissance = table.Column<string>(type: "TEXT", maxLength: 10, nullable: true),
                    Extra = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StageCandidats", x => new { x.SessionId, x.Id });
                });

            migrationBuilder.CreateIndex(
                name: "IX_Eleves_SessionId_Ordre",
                table: "Eleves",
                columns: new[] { "SessionId", "Ordre" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Amenagements");

            migrationBuilder.DropTable(
                name: "Eleves");

            migrationBuilder.DropTable(
                name: "Enseignants");

            migrationBuilder.DropTable(
                name: "Epreuves");

            migrationBuilder.DropTable(
                name: "Salles");

            migrationBuilder.DropTable(
                name: "Sessions");

            migrationBuilder.DropTable(
                name: "StageCandidats");

            migrationBuilder.DropColumn(
                name: "Accent",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "AutresParametres",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "DateImpression",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "IntituleEvaluation",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "Theme",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "TypeEvaluation",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "VisaLibelle",
                table: "Etablissements");

            migrationBuilder.DropColumn(
                name: "VisaMasque",
                table: "Etablissements");
        }
    }
}
