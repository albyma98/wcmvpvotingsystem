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

FROM scratch AS mcp
COPY --from=build /out/abx-mcp /abx-mcp
USER 65532:65532
ENTRYPOINT ["/abx-mcp"]
