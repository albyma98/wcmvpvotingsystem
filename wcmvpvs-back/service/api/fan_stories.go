package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/albyma98/wcmvpvotingsystem/wcmvpvs-back/service/api/reqcontext"
	"github.com/albyma98/wcmvpvotingsystem/wcmvpvs-back/service/database"
	"github.com/go-chi/chi/v5"
)

const fanStoriesPrivacyVersion = "fan-stories-privacy-1"
const fanStoriesConsentVersion = "fan-stories-consent-1"

func registerFanStoriesRoutes(rt *_router) {
	const fan = "/fan/fan-stories"
	rt.router.Get(fan, rt.wrap(rt.getFanStories))
	rt.router.Post(fan, rt.wrap(rt.joinFanStories))
	rt.router.Delete(fan, rt.wrap(rt.withdrawFanStories))
	rt.router.Post(fan+"/signals", rt.wrap(rt.recordFanStoriesSignal))

	const master = "/admin/master/fan-stories"
	rt.router.Get(master, rt.wrapAdmin(rt.getFanStoriesDashboard))
	rt.router.Put(master+"/settings", rt.wrapAdmin(rt.setFanStoriesEnabled))
	rt.router.Put(master+"/organizations/{id}", rt.wrapAdmin(rt.setFanStoriesEnabled))
	rt.router.Patch(master+"/enrollments/{id}", rt.wrapAdmin(rt.updateFanStoriesEnrollment))
}

func fanStoriesError(w http.ResponseWriter, status int, code string) {
	_ = writeJSON(w, status, map[string]string{"error": code})
}

func fanStoriesFailure(w http.ResponseWriter, ctx reqcontext.RequestContext, err error) {
	switch {
	case errors.Is(err, sql.ErrNoRows):
		fanStoriesError(w, http.StatusNotFound, "not_found")
	case errors.Is(err, database.ErrFanStoriesUnavailable):
		fanStoriesError(w, http.StatusConflict, "fan_stories_unavailable")
	case errors.Is(err, database.ErrFanStoriesConflict):
		fanStoriesError(w, http.StatusConflict, "fan_stories_entry_changed")
	default:
		ctx.Logger.WithError(err).Error("fan stories operation failed")
		fanStoriesError(w, http.StatusInternalServerError, "fan_stories_failed")
	}
}

func readFanStoriesJSON(w http.ResponseWriter, r *http.Request, value interface{}) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil || decoder.Decode(new(interface{})) != io.EOF {
		fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_request")
		return false
	}
	return true
}

func (rt *_router) fanStoriesFan(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) (int, bool) {
	w.Header().Set("Cache-Control", "no-store")
	token := strings.TrimSpace(r.Header.Get("X-Fan-Session"))
	if token == "" || ctx.OrganizationID <= 0 {
		fanStoriesError(w, http.StatusUnauthorized, "fan_verification_required")
		return 0, false
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	fanID, err := store.AuthenticatedFan(r.Context(), ctx.OrganizationID, token)
	if errors.Is(err, sql.ErrNoRows) {
		fanStoriesError(w, http.StatusUnauthorized, "fan_verification_required")
		return 0, false
	}
	if err != nil {
		fanStoriesFailure(w, ctx, err)
		return 0, false
	}
	return fanID, true
}

type fanStoriesDocuments struct {
	PrivacyVersion string   `json:"privacy_version"`
	ConsentVersion string   `json:"consent_version"`
	Title          string   `json:"title"`
	Intro          []string `json:"intro"`
	Consent        string   `json:"consent"`
	Privacy        []string `json:"privacy"`
}

func (rt *_router) getFanStories(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	fanID, ok := rt.fanStoriesFan(w, r, ctx)
	if !ok {
		return
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	state, err := store.State(r.Context(), ctx.OrganizationID, fanID)
	if err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	reply := struct {
		database.FanStoriesState
		Documents *fanStoriesDocuments `json:"documents,omitempty"`
	}{FanStoriesState: state}
	if state.BannerVisible {
		reply.Documents = &fanStoriesDocuments{
			PrivacyVersion: fanStoriesPrivacyVersion,
			ConsentVersion: fanStoriesConsentVersion,
			Title:          "Questa volta, il protagonista sei tu.",
			Intro: []string{
				"Stiamo dando vita ad ABX Fan Stories, un progetto dedicato alle persone che vivono lo sport dagli spalti.",
				"Vogliamo conoscere la tua storia, la tua passione e il tuo legame con la squadra attraverso una breve intervista.",
				"Lascia la tua disponibilità e potresti essere ricontattato per partecipare. Nessun impegno, solo la tua passione.",
			},
			Consent: "Con «Ci sto!» accetti di essere ricontattato solo per ABX Fan Stories, se nel tuo profilo è disponibile un numero verificato. Puoi ritirare la disponibilità dal profilo tifoso. Per pubblicare immagini, voce o intervista serve un’autorizzazione separata.",
			Privacy: []string{
				"Il titolare è Alberto Marra (alberto@arenaboostx.com). Con la tua adesione ci autorizzi a usare il recapito verificato del profilo per organizzare un’eventuale intervista per ABX Fan Stories.",
				"Lo staff editoriale autorizzato di ArenaBoostX usa nickname, società, recapito, disponibilità e attività di piattaforma già registrate per gestire le selezioni. Conserviamo anche la data e la versione dei testi di adesione.",
				"Se sei minorenne, coinvolgi un genitore o tutore. Prima di programmare l’intervista verifichiamo la maggiore età oppure il coinvolgimento e l’autorizzazione del genitore o tutore.",
				"Misuriamo internamente l’andamento dell’iniziativa. Se configurato, PostHog EU riceve gli eventi della campagna con la società e un identificativo casuale diverso per ogni evento.",
				"Puoi ritirare la disponibilità in qualsiasi momento dal profilo tifoso. Il ritiro interrompe i contatti per questa iniziativa. Conserviamo la prova dell’adesione e del ritiro finché necessaria a gestire la richiesta e tutelare eventuali diritti. Scrivi ad alberto@arenaboostx.com per chiedere accesso, rettifica o cancellazione dei dati. Puoi presentare un reclamo al Garante per la protezione dei dati personali.",
			},
		}
	}
	_ = writeJSON(w, http.StatusOK, reply)
}

func (rt *_router) joinFanStories(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	fanID, ok := rt.fanStoriesFan(w, r, ctx)
	if !ok {
		return
	}
	var input struct {
		PrivacyVersion string `json:"privacy_version"`
		ConsentVersion string `json:"consent_version"`
	}
	if !readFanStoriesJSON(w, r, &input) {
		return
	}
	if input.PrivacyVersion != fanStoriesPrivacyVersion || input.ConsentVersion != fanStoriesConsentVersion {
		fanStoriesError(w, http.StatusConflict, "fan_stories_documents_changed")
		return
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	if err := store.Join(r.Context(), ctx.OrganizationID, fanID, input.PrivacyVersion, input.ConsentVersion); err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (rt *_router) withdrawFanStories(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	fanID, ok := rt.fanStoriesFan(w, r, ctx)
	if !ok {
		return
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	if err := store.Withdraw(r.Context(), ctx.OrganizationID, fanID); err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (rt *_router) recordFanStoriesSignal(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	fanID, ok := rt.fanStoriesFan(w, r, ctx)
	if !ok {
		return
	}
	var input struct {
		Event string `json:"event"`
	}
	if !readFanStoriesJSON(w, r, &input) {
		return
	}
	switch input.Event {
	case database.FanStoriesViewed, database.FanStoriesClicked, database.FanStoriesNotNow:
	default:
		fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_signal")
		return
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	if err := store.RecordBannerActivity(r.Context(), ctx.OrganizationID, fanID, input.Event); err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (rt *_router) getFanStoriesDashboard(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	w.Header().Set("Cache-Control", "no-store")
	if !rt.ensureSuperAdmin(w, ctx) {
		return
	}
	params := r.URL.Query()
	orgID := 0
	if raw := params.Get("organization_id"); raw != "" {
		var err error
		orgID, err = strconv.Atoi(raw)
		if err != nil || orgID <= 0 {
			fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_filter")
			return
		}
	}
	status := params.Get("status")
	search := strings.TrimSpace(params.Get("q"))
	page, _ := strconv.Atoi(params.Get("page"))
	if status != "" && !database.IsFanStoriesStatus(status) || len(search) > 400 || page < 0 || page > 100000 {
		fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_filter")
		return
	}
	if page == 0 {
		page = 1
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	dashboard, err := store.Dashboard(r.Context(), database.FanStoriesFilter{
		OrganizationID: orgID, Status: status, Search: search, Sort: params.Get("sort"),
		Ascending: params.Get("direction") == "asc", Offset: (page - 1) * database.FanStoriesPageSize,
	})
	if err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	_ = writeJSON(w, http.StatusOK, dashboard)
}

func (rt *_router) setFanStoriesEnabled(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	if !rt.ensureSuperAdmin(w, ctx) {
		return
	}
	orgID := 0
	if raw := chi.URLParam(r, "id"); raw != "" {
		var err error
		orgID, err = strconv.Atoi(raw)
		if err != nil || orgID <= 0 {
			fanStoriesError(w, http.StatusBadRequest, "invalid_organization")
			return
		}
	}
	var input struct {
		Enabled *bool `json:"enabled"`
	}
	if !readFanStoriesJSON(w, r, &input) {
		return
	}
	if input.Enabled == nil {
		fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_request")
		return
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	if err := store.SetEnabled(r.Context(), orgID, *input.Enabled); err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (rt *_router) updateFanStoriesEnrollment(w http.ResponseWriter, r *http.Request, ctx reqcontext.RequestContext) {
	if !rt.ensureSuperAdmin(w, ctx) {
		return
	}
	id, err := strconv.Atoi(chi.URLParam(r, "id"))
	if err != nil || id <= 0 {
		fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_entry")
		return
	}
	var input struct {
		Revision             int    `json:"revision"`
		Status               string `json:"status"`
		Notes                string `json:"notes"`
		EligibilityConfirmed bool   `json:"eligibility_confirmed"`
	}
	if !readFanStoriesJSON(w, r, &input) {
		return
	}
	if input.Revision <= 0 || !database.IsFanStoriesStatus(input.Status) || utf8.RuneCountInString(input.Notes) > 1500 {
		fanStoriesError(w, http.StatusBadRequest, "invalid_fan_stories_entry")
		return
	}
	if database.FanStoriesNeedsEligibility(input.Status) && !input.EligibilityConfirmed {
		fanStoriesError(w, http.StatusUnprocessableEntity, "fan_stories_eligibility_required")
		return
	}
	store := database.FanStoriesStore{DB: rt.db.SQLConn()}
	if err := store.Update(r.Context(), id, input.Revision, input.Status, strings.TrimSpace(input.Notes), input.EligibilityConfirmed); err != nil {
		fanStoriesFailure(w, ctx, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
