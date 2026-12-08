FROM golang:1.26.11-bookworm AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ ./cmd/
COPY internal/ ./internal/
RUN go build -mod=readonly -trimpath -o /out/abx-mcp ./cmd/abx-mcp \
    && go build -mod=readonly -trimpath -o /out/abx-snapshot ./cmd/abx-snapshot

FROM scratch AS snapshot-tool
COPY --from=build /out/abx-snapshot /abx-snapshot
USER 65532:65532
ENTRYPOINT ["/abx-snapshot"]

FROM build AS mobile-pilot-build
RUN go build -mod=readonly -trimpath -o /out/abx-mobile-pilot ./cmd/abx-mobile-pilot \
    && /out/abx-mobile-pilot -build-snapshot /out/pilot-snapshot

FROM scratch AS mobile-pilot
COPY --from=mobile-pilot-build /out/abx-mobile-pilot /abx-mobile-pilot
COPY --from=mobile-pilot-build --chown=65532:65532 /out/pilot-snapshot /pilot-snapshot
USER 65532:65532
ENTRYPOINT ["/abx-mobile-pilot"]

FROM build AS nightly-snapshot-build
RUN go build -mod=readonly -trimpath -o /out/abx-nightly-snapshot ./cmd/abx-nightly-snapshot

FROM scratch AS nightly-snapshot
COPY --from=nightly-snapshot-build /out/abx-nightly-snapshot /abx-nightly-snapshot

FROM build AS mobile-access-build
RUN go build -mod=readonly -trimpath -o /out/abx-mobile-access ./cmd/abx-mobile-access

FROM scratch AS mobile-access
COPY --from=mobile-access-build /out/abx-mobile-access /abx-mobile-access
USER 65532:65532
ENTRYPOINT ["/abx-mobile-access"]

FROM scratch AS mcp
COPY --from=build /out/abx-mcp /abx-mcp
USER 65532:65532
ENTRYPOINT ["/abx-mcp"]
